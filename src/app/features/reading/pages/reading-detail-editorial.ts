import { Lesson } from '../api/reading.models';

export interface ReadingDetailImage {
  src: string;
  altKey: string;
  captionKey: string;
  credit: string;
  creditUrl: string;
  width: number;
  height: number;
}

export interface ReadingDetailEditorial {
  compactAttribution: boolean;
  questionAuthor: string;
  archiveYear: number | null;
  image: ReadingDetailImage | null;
}

const SOURCE = 'Source: VOA Learning English (learningenglish.voanews.com). ';
const QUESTIONS = 'Paragraph grouping and comprehension questions by TNEnglish.';
const CONVERSATION = `${SOURCE}Original conversation text; Professor Bot teaching asides and multimedia are omitted. ${QUESTIONS}`;
const ARCHIVE = (year: number) =>
  `${SOURCE}Archive report (${year}); all dates and statistics refer to the original publication, not current conditions. ${QUESTIONS}`;
const PARKS_SOURCE =
  'https://learningenglish.voanews.com/a/a-23-2009-09-27-voa1-83141112/112403.html';
const LIBRARIES_SOURCE =
  'https://learningenglish.voanews.com/a/parent-library-vietnam-books-children/1563820.html';
const PARKS_IMAGE: ReadingDetailImage = {
  src: '/images/reading/rocky-mountain-nps.webp',
  altKey: 'reading.detailPhotoAlt',
  captionKey: 'reading.detailPhotoPlace',
  credit: 'National Park Service',
  creditUrl: 'https://commons.wikimedia.org/wiki/File:Rocky_Mountain_National_Park_PA162782.jpg',
  width: 1440,
  height: 1077,
};

/** Reviewed presentation assets, not authoring metadata or a replacement for source rights. */
export function readingDetailEditorial(lesson: Lesson | null): ReadingDetailEditorial {
  const provenance = lesson?.metadata.provenance;
  const sourceUrl = provenance?.sourceUrl ?? '';
  const archiveYear =
    sourceUrl === PARKS_SOURCE ? 2009 : sourceUrl === LIBRARIES_SOURCE ? 2012 : null;
  const reviewedSource =
    provenance?.rightsConfirmed === true &&
    provenance.sourceName === 'VOA Learning English' &&
    /^https:\/\/learningenglish\.voanews\.com\/a\//.test(sourceUrl) &&
    provenance.rightsUrl === 'https://learningenglish.voanews.com/p/6861.html' &&
    provenance.license ===
      'VOA original educational text: public domain with attribution under its published reuse policy; no third-party media included.';
  // Only shorten the reviewed corpus wording. Other/custom credits remain visible in full.
  const compactAttribution =
    reviewedSource &&
    provenance.attribution === (archiveYear ? ARCHIVE(archiveYear) : CONVERSATION);
  const questionAuthor = provenance?.questionAuthor ?? '';
  return {
    compactAttribution,
    questionAuthor:
      compactAttribution &&
      /^TNEnglish editorial preparation, \d{4}-\d{2}-\d{2}$/.test(questionAuthor)
        ? 'TN English'
        : questionAuthor,
    archiveYear,
    image: reviewedSource && sourceUrl === PARKS_SOURCE ? PARKS_IMAGE : null,
  };
}
