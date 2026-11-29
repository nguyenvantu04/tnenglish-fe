import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnDestroy, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { API_CONFIG } from '../../../../core/config/api.config';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
interface Voice { id: string; name: string; language: string; }
interface Policy { managed: boolean; connectionId: string; revision: number; defaultVoice: string; voices: Voice[]; }
interface Editor { policy: Policy; assignedConnectionId: string; connectionName: string; model: string; stale: boolean; verifiedVoices: string[]; }
interface Catalog { ok: boolean; voices: Voice[]; nextPageToken: string; errorCode: string; }
@Component({
  selector: 'app-admin-ai-voices', standalone: true,
  imports: [FormsModule, TranslocoDirective, NgSelectComponent, NgOptionComponent, DropdownDefaultsDirective, AdminConfirmDialogComponent],
  templateUrl: './admin-ai-voices.html', changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminAiVoices implements OnDestroy {
  private readonly http=inject(HttpClient);
  private readonly destroy=inject(DestroyRef);
  private readonly i18n=inject(TranslocoService);
  readonly base=`${API_CONFIG.baseUrl}/admin/ai-voices`;
  readonly tasks=['speaking.realtime','speaking.voice-preview','speaking.tts'];
  task='speaking.realtime';
  readonly editor=signal<Editor|null>(null);
  readonly busy=signal(false);
  readonly error=signal('');
  readonly message=signal('');
  readonly library=signal(false);
  readonly catalog=signal<Voice[]>([]);
  readonly nextPage=signal('');
  readonly selected=signal<Voice[]>([]);
  readonly verified=signal<string[]>([]);
  readonly playing=signal('');
  readonly audioUrl=signal('');
  readonly confirmation=signal<{title:string;message:string;confirmLabel:string}|null>(null);
  private resolver?: (value:boolean)=>void;
  private readonly seenPages=new Set<string>();
  private original=JSON.stringify({voices:[],defaultVoice:''});
  search=''; language=''; manual=''; defaultVoice='';
  constructor(){this.load();}
  dirty():boolean{return this.original!==JSON.stringify({voices:this.selected(),defaultVoice:this.defaultVoice});}
  canLeave():boolean|Promise<boolean>{return this.busy()?false:!this.dirty()||this.confirm('discardTitle','discardText','discard');}
  @HostListener('window:beforeunload',['$event']) beforeUnload(e:BeforeUnloadEvent){if(this.dirty()||this.busy()){e.preventDefault();e.returnValue='';}}
  private confirm(title:string,message:string,label:string):Promise<boolean>{
    if(this.confirmation())return Promise.resolve(false);
    this.confirmation.set({title:this.i18n.translate('adminVoices.'+title),message:this.i18n.translate('adminVoices.'+message),confirmLabel:this.i18n.translate('adminVoices.'+label)});
    return new Promise(resolve=>this.resolver=resolve);
  }
  answer(value:boolean){this.confirmation.set(null);this.resolver?.(value);this.resolver=undefined;}
  async changeTask(value:string){
    if(value===this.task||this.busy())return;
    if(this.dirty()&&!await this.confirm('discardTitle','discardText','discard'))return;
    this.task=value;this.load();
  }
  async refresh(){if(this.busy()||(this.dirty()&&!await this.confirm('discardTitle','discardText','discard')))return;this.load();}
  private load(){
    this.stop();this.busy.set(true);this.error.set('');this.message.set('');this.library.set(false);this.catalog.set([]);this.nextPage.set('');this.seenPages.clear();this.search='';this.language='';this.manual='';
    this.http.get<Editor>(`${this.base}/${this.task}`).pipe(takeUntilDestroyed(this.destroy)).subscribe({next:e=>{
      this.editor.set(e);this.selected.set(e.policy.voices.map(v=>({...v})));this.defaultVoice=e.policy.defaultVoice;this.verified.set(e.verifiedVoices);
      this.original=JSON.stringify({voices:this.selected(),defaultVoice:this.defaultVoice});this.busy.set(false);
    },error:()=>{this.busy.set(false);this.editor.set(null);this.error.set('loadError');}});
  }
  fetch(more=false){
    const e=this.editor();if(this.busy()||!e?.assignedConnectionId)return;
    if(!more)this.seenPages.clear();
    const token=more?this.nextPage():'';if(token)this.seenPages.add(token);
    this.busy.set(true);this.error.set('');
    this.http.post<Catalog>(`${this.base}/${this.task}/catalog`,{connectionId:e.assignedConnectionId,pageToken:more?this.nextPage():''}).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:r=>{this.busy.set(false);if(!r.ok){this.error.set('catalogError');return;}
        this.catalog.set([...new Map([...(more?this.catalog():[]),...r.voices].map(v=>[v.id,v])).values()].slice(0,2000));
        this.nextPage.set(this.catalog().length>=2000||this.seenPages.has(r.nextPageToken)?'':r.nextPageToken);this.library.set(true);},error:()=>{this.busy.set(false);this.error.set('catalogError');},
    });
  }
  languages():string[]{return [...new Set(this.catalog().map(v=>v.language).filter(Boolean))].sort();}
  visible():Voice[]{const q=this.search.toLocaleLowerCase().trim();return this.catalog().filter(v=>(!this.language||v.language===this.language)&&(!q||`${v.name} ${v.id} ${v.language}`.toLocaleLowerCase().includes(q)));}
  contains(id:string){return this.selected().some(v=>v.id===id);}
  add(v:Voice){if(this.contains(v.id)||this.selected().length>=24)return;this.selected.update(vs=>[...vs,{id:v.id,name:v.name.slice(0,100),language:v.language}]);if(!this.defaultVoice)this.defaultVoice=v.id;}
  addManual(){const id=this.manual.trim();if(!/^[A-Za-z0-9_-]{1,160}$/.test(id)){this.error.set('invalidId');return;}this.add({id,name:id,language:''});this.manual='';this.error.set('');}
  remove(id:string){this.selected.update(vs=>vs.filter(v=>v.id!==id));if(this.defaultVoice===id)this.defaultVoice='';}
  rename(id:string,name:string){this.selected.update(vs=>vs.map(v=>v.id===id?{...v,name}:v));}
  async preview(v:Voice){
    const e=this.editor();if(!e?.assignedConnectionId||this.busy())return;
    const cached=this.verified().includes(v.id);
    if(!cached&&!await this.confirm('previewTitle',this.task==='speaking.realtime'?'liveCost':'ttsCost','generate'))return;
    this.stop();this.busy.set(true);this.error.set('');
    this.http.post(`${this.base}/${this.task}/preview`,{connectionId:e.assignedConnectionId,voice:v.id,generate:!cached},{responseType:'blob'}).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:blob=>{this.busy.set(false);this.verified.update(ids=>[...new Set([...ids,v.id])]);this.audioUrl.set(URL.createObjectURL(blob));this.playing.set(v.name);},
      error:(err:HttpErrorResponse)=>{void this.previewFailure(err);},
    });
  }
  private async previewFailure(err:HttpErrorResponse){
    let key='previewError';
    try {
      const body=err.error instanceof Blob?JSON.parse(await err.error.text()):err.error;
      const keys:Record<string,string>={VOICE_TIMEOUT:'previewTimeout',VOICE_AUTH_FAILED:'previewAuth',
        VOICE_RATE_LIMITED:'previewRateLimit',VOICE_NOT_SUPPORTED:'previewUnsupported',
        VOICE_INVALID_AUDIO:'previewInvalidAudio',VOICE_AUDIO_TOO_LARGE:'previewTooLarge',
        VOICE_TRANSPORT_ERROR:'previewTransport',VOICE_BUSY:'previewBusy',VOICE_POLICY_CONFLICT:'conflict'};
      key=keys[body?.message]??'previewError';
    } catch { /* Keep a safe generic message; never display provider text. */ }
    if(!this.destroy.destroyed){this.busy.set(false);this.error.set(key);}
  }
  saveReady(){return this.dirty()&&!!this.editor()?.assignedConnectionId&&this.selected().length>0&&this.selected().some(v=>v.id===this.defaultVoice)&&this.selected().every(v=>!!v.name.trim()&&this.verified().includes(v.id));}
  async save(){
    const e=this.editor();if(!e||this.busy()||!this.saveReady()||!await this.confirm('saveTitle','saveText','save'))return;
    this.busy.set(true);this.error.set('');
    this.http.put<Policy>(`${this.base}/${this.task}`,{connectionId:e.assignedConnectionId,expectedRevision:e.policy.revision,defaultVoice:this.defaultVoice,voices:this.selected()}).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:p=>{this.editor.set({...e,policy:p,stale:false});this.original=JSON.stringify({voices:this.selected(),defaultVoice:this.defaultVoice});this.busy.set(false);this.message.set('saved');},
      error:(err:HttpErrorResponse)=>{this.busy.set(false);this.error.set(err.status===409?'conflict':'saveError');},
    });
  }
  stop(){if(this.audioUrl())URL.revokeObjectURL(this.audioUrl());this.audioUrl.set('');this.playing.set('');}
  ngOnDestroy(){this.stop();this.resolver?.(false);}
}
