import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import {
  TranslocoDirective,
  TranslocoService,
  provideTransloco,
  provideTranslocoScope,
} from '@jsverse/transloco';
import { TranslocoHttpLoader } from '../../src/app/transloco-loader';
import {
  StrokeIcon,
  StrokeIconName,
} from '../../src/app/shared/components/stroke-icon/stroke-icon';

const VI = {
  preview: 'Bản xem trước · Dữ liệu minh họa',
  current: 'Xem bản đang dùng',
  hideImage: 'Ẩn ảnh',
  showImage: 'Hiện ảnh',
  reading: 'Luyện đọc',
  library: 'Thư viện bài đọc',
  overview: 'Tổng quan',
  home: 'Trang chủ',
  practice: 'Luyện tập',
  dictation: 'Chính tả',
  shadowing: 'Shadowing',
  speaking: 'Luyện nói',
  vocabulary: 'Luyện từ vựng',
  games: 'Trò chơi',
  wordlist: 'Danh sách từ',
  environment: 'Thiên nhiên',
  article: 'Bài phóng sự',
  title: 'National Parks: Protection and Public Enjoyment',
  summary:
    'Khám phá hai nhiệm vụ của công viên quốc gia: bảo tồn thiên nhiên và mở cửa cho mọi người.',
  length: 'Độ dài',
  words: '1.306 từ',
  questions: 'Câu hỏi',
  questionCount: '8 câu',
  estimated: 'Thời gian dự kiến',
  duration: '25 phút',
  noLimit: 'Không giới hạn thời gian',
  inProgress: 'Đang làm',
  notStarted: 'Chưa bắt đầu',
  progress: 'Đã trả lời {{answered}}/8 câu',
  continue: 'Tiếp tục bài đọc',
  start: 'Bắt đầu bài đọc',
  restart: 'Bắt đầu lại',
  source: 'Nguồn',
  questionAuthor: 'Câu hỏi',
  archive: 'Bài lưu trữ năm 2009; số liệu phản ánh thời điểm xuất bản.',
  photoPlace: 'Rocky Mountain National Park, Hoa Kỳ',
  photoCredit: 'Ảnh: National Park Service · Phạm vi công cộng tại Hoa Kỳ',
  photoAlt: 'Dãy núi đá cao, mảng tuyết và hồ nhỏ trong Rocky Mountain National Park',
  openMenu: 'Mở menu',
  closeMenu: 'Đóng menu',
  navigation: 'Điều hướng xem trước',
  skip: 'Đến nội dung bài đọc',
  switchLanguage: 'Switch to English',
  demoActionTitle: 'Đây là bản xem trước giao diện',
  demoActionBody:
    'Nút làm bài chưa kết nối với lượt học thật. Tiến độ minh họa và thao tác ở đây không thay đổi dữ liệu của bạn.',
  restartTitle: 'Bắt đầu lại bản minh họa?',
  restartBody: 'Đặt tiến độ minh họa về 0/8 câu. Lượt làm thật của bạn không thay đổi.',
  cancel: 'Hủy',
  close: 'Đóng',
  resetPreview: 'Đặt lại minh họa',
};
const EN: Record<keyof typeof VI, string> = {
  preview: 'UI preview · Sample progress',
  current: 'View current page',
  hideImage: 'Hide image',
  showImage: 'Show image',
  reading: 'Reading practice',
  library: 'Reading library',
  overview: 'Overview',
  home: 'Home',
  practice: 'Practice',
  dictation: 'Dictation',
  shadowing: 'Shadowing',
  speaking: 'Speaking practice',
  vocabulary: 'Practice vocabulary',
  games: 'Games',
  wordlist: 'My wordlist',
  environment: 'Nature',
  article: 'Feature article',
  title: VI.title,
  summary:
    'Explore the two missions of national parks: protecting nature and welcoming the public.',
  length: 'Length',
  words: '1,306 words',
  questions: 'Questions',
  questionCount: '8 questions',
  estimated: 'Estimated time',
  duration: '25 min',
  noLimit: 'No time limit',
  inProgress: 'In progress',
  notStarted: 'Not started',
  progress: '{{answered}}/8 questions answered',
  continue: 'Continue reading',
  start: 'Start reading',
  restart: 'Start again',
  source: 'Source',
  questionAuthor: 'Questions',
  archive: 'Archived report from 2009; figures reflect the original publication.',
  photoPlace: 'Rocky Mountain National Park, USA',
  photoCredit: 'Photo: National Park Service · Public domain in the United States',
  photoAlt: 'Tall rocky peaks, patches of snow and a small lake in Rocky Mountain National Park',
  openMenu: 'Open menu',
  closeMenu: 'Close menu',
  navigation: 'Preview navigation',
  skip: 'Skip to reading details',
  switchLanguage: 'Chuyển sang tiếng Việt',
  demoActionTitle: 'This is a UI preview',
  demoActionBody:
    'The reading action is not connected to a real attempt. Sample progress and actions here do not change your learning data.',
  restartTitle: 'Restart the sample?',
  restartBody: 'Reset sample progress to 0/8 questions. Your real attempt will not change.',
  cancel: 'Cancel',
  close: 'Close',
  resetPreview: 'Reset sample',
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon],
  providers: [
    provideTranslocoScope({
      scope: 'reading-detail-preview',
      alias: 'detailPreview',
      loader: { vi: () => Promise.resolve(VI), en: () => Promise.resolve(EN) },
    }),
  ],
  templateUrl: './reading-detail-preview.html',
  styleUrl: './reading-detail-preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ReadingDetailPreview {
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  readonly lang = signal(this.transloco.getActiveLang());
  readonly showImage = signal(true);
  readonly drawer = signal(false);
  readonly answered = signal(3);
  readonly mode = signal<'continue' | 'restart'>('continue');
  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('actionDialog');
  readonly menuDialog = viewChild<ElementRef<HTMLDialogElement>>('menuDialog');
  private opener: HTMLElement | null = null;
  private menuOpener: HTMLElement | null = null;
  readonly nav: ReadonlyArray<{ icon: StrokeIconName; key: string; path: string }> = [
    { icon: 'pen', key: 'dictation', path: '/home/dictation' },
    { icon: 'mic', key: 'shadowing', path: '/home/shadowing' },
    { icon: 'message-circle', key: 'speaking', path: '/home/speaking' },
    { icon: 'file-text', key: 'reading', path: '/home/reading' },
    { icon: 'book', key: 'vocabulary', path: '/vocab' },
    { icon: 'gamepad', key: 'games', path: '/vocab/games' },
  ];
  toggleLanguage(): void {
    const next = this.lang() === 'vi' ? 'en' : 'vi';
    this.transloco.setActiveLang(next);
    this.document.documentElement.lang = next;
    this.lang.set(next);
  }
  openAction(mode: 'continue' | 'restart'): void {
    this.mode.set(mode);
    this.opener = this.document.activeElement as HTMLElement | null;
    this.dialog()?.nativeElement.showModal();
  }
  closeAction(): void {
    this.dialog()?.nativeElement.close();
  }
  actionClosed(): void {
    this.document.defaultView?.requestAnimationFrame(() => {
      const target = this.opener?.isConnected
        ? this.opener
        : this.document.querySelector<HTMLElement>('.lesson-actions .primary-action');
      target?.focus({ preventScroll: true });
    });
  }
  resetPreview(): void {
    this.answered.set(0);
    this.closeAction();
  }
  openMenu(): void {
    this.menuOpener = this.document.activeElement as HTMLElement | null;
    this.drawer.set(true);
    this.menuDialog()?.nativeElement.showModal();
  }
  closeMenu(): void {
    this.menuDialog()?.nativeElement.close();
  }
  menuClosed(): void {
    this.drawer.set(false);
    this.menuOpener?.focus({ preventScroll: true });
  }
}

bootstrapApplication(ReadingDetailPreview, {
  providers: [
    provideHttpClient(),
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: false,
      },
      loader: TranslocoHttpLoader,
    }),
  ],
}).catch(console.error);
