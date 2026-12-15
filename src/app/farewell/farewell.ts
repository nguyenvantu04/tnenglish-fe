import { ChangeDetectionStrategy, Component, Injectable } from '@angular/core';
import { TranslocoDirective, TranslocoLoader, Translation } from '@jsverse/transloco';
import { of } from 'rxjs';

// Kept local so the farewell remains available without the API or translation requests.
@Injectable({ providedIn: 'root' })
export class FarewellTranslations implements TranslocoLoader {
  getTranslation(lang: string) {
    const translations: Record<string, Translation> = {
      vi: {
        farewell: {
          brand: 'TNEnglish',
          eyebrow: 'Một chặng đường khép lại',
          title: 'Cảm ơn vì đã',
          titleAccent: 'cùng nhau đi qua.',
          announcement: 'Mình đã tốt nghiệp, nên TNEnglish xin chính thức dừng hoạt động.',
          thanks: 'Cảm ơn bạn đã ghé thăm, học tập và trở thành một phần của hành trình này. Từng chút đồng hành đều là điều mình rất trân trọng.',
          goodbye: 'Thân ái và tạm biệt,',
          promise: 'hẹn gặp lại khi còn đam mê.',
          signature: 'Người tạo nên TNEnglish',
          footer: 'Khép lại một hành trình. Giữ lại những điều đẹp đẽ.',
          status: 'Đã dừng hoạt động',
        },
      },
      en: {
        farewell: {
          brand: 'TNEnglish',
          eyebrow: 'A chapter comes to a close',
          title: 'Thank you for',
          titleAccent: 'being part of the journey.',
          announcement: 'I have graduated, and TNEnglish is officially closing.',
          thanks: 'Thank you for visiting, learning, and being a part of this journey. Every moment of your support means so much to me.',
          goodbye: 'With love, goodbye,',
          promise: 'until passion brings us together again.',
          signature: 'The creator of TNEnglish',
          footer: 'A journey ends. The good memories stay.',
          status: 'Closed',
        },
      },
    };
    return of(translations[lang] ?? translations['vi']);
  }
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './farewell.html',
  styleUrl: './farewell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FarewellComponent {}
