export type Bilingual = { vi: string; en: string };
export type PosKey = 'noun' | 'verb' | 'adjective' | 'phrase';
export type WordSource = 'READING' | 'DICTIONARY' | 'MANUAL';

export interface CatalogEntry {
  word: string;
  base: string;
  forms: string[];
  ipa: string;
  pos: PosKey;
  level: 'A2' | 'B1' | 'B2';
  setName: Bilingual;
  meaning: Bilingual;
  definition: string;
  other: Bilingual;
  example: string;
  explanation: Bilingual;
  nuance: Bilingual;
  synonyms: string[];
  antonyms: string[];
  collocations: string[];
}

export interface SavedWordRecord {
  word: string;
  meaning: string;
  pronunciation: string;
  partOfSpeech: PosKey | '';
  contextSentence: string;
  note: string;
  source: WordSource;
  mastered: boolean;
}

export const PASSAGE_PARAGRAPHS = [
  'The United States established its first national park in 1872. Today, protected natural spaces give people a place to walk, watch wildlife, and spend time away from busy streets.',
  'A park is more than a place to visit. It can protect a river, shelter rare plants, or keep an old forest standing. Visitors share a responsibility to leave these places as they found them.',
  'There is sometimes a conflict between welcoming more people and protecting a fragile landscape. Clear paths and careful planning can help, but every place needs its own approach.',
];

export const SYSTEM_CATALOG: readonly CatalogEntry[] = [
  {
    word: 'established',
    base: 'establish',
    forms: ['establish', 'establishes', 'establishing', 'established'],
    ipa: '/ɪˈstæb.lɪʃt/',
    pos: 'verb',
    level: 'B1',
    setName: { vi: 'Thiên nhiên và Xã hội', en: 'Nature and Society' },
    meaning: { vi: 'thành lập, thiết lập', en: 'created or officially set up' },
    definition:
      'To start an organisation, system, or protected area and put it on a lasting basis.',
    other: {
      vi: '“Establish” cũng có thể là xác minh một sự thật: establish the facts.',
      en: '“Establish” can also mean to confirm something: establish the facts.',
    },
    example: 'The town established a small nature reserve in 1998.',
    explanation: {
      vi: 'Trong câu này, “established” nói về việc chính thức thành lập một vườn quốc gia, không chỉ tìm thấy một vùng đất. Động từ ở quá khứ đơn vì sự việc diễn ra vào năm 1872.',
      en: 'Here, “established” means officially creating a national park, not simply finding an area of land. It is in the past simple because the event took place in 1872.',
    },
    nuance: {
      vi: '“Founded” thường dùng cho tổ chức hoặc trường học. Với vườn quốc gia, “established” tự nhiên và chính xác hơn.',
      en: '“Founded” often describes organisations or institutions. “Established” is the more natural choice for a national park.',
    },
    synonyms: ['set up', 'created'],
    antonyms: ['abolished'],
    collocations: ['establish a national park', 'establish a rule', 'establish a connection'],
  },
  {
    word: 'national',
    base: 'national',
    forms: ['national', 'nationally'],
    ipa: '/ˈnæʃ.ən.əl/',
    pos: 'adjective',
    level: 'A2',
    setName: { vi: 'Thiên nhiên và Xã hội', en: 'Nature and Society' },
    meaning: { vi: 'thuộc quốc gia, cấp nhà nước', en: 'relating to a whole country' },
    definition: 'Owned, managed, or typical of an entire country rather than one local area.',
    other: {
      vi: 'Khi là danh từ, “a national” chỉ công dân của một quốc gia (vd: foreign nationals).',
      en: 'As a noun, “a national” refers to a citizen of a particular country.',
    },
    example: 'The museum is part of our national heritage.',
    explanation: {
      vi: '“National” đứng trước “park” để chỉ công viên được bảo vệ ở cấp quốc gia, phân biệt với công viên địa phương hay công viên đô thị.',
      en: '“National” modifies “park” to show the area is protected at the country level, unlike a local city park.',
    },
    nuance: {
      vi: 'Đừng nhầm cách đọc: “nation” là /ˈneɪ.ʃən/, nhưng “national” chuyển sang /ˈnæʃ.ən.əl/.',
      en: 'Watch the vowel change: “nation” uses /eɪ/, while “national” uses /æ/.',
    },
    synonyms: ['nationwide', 'state'],
    antonyms: ['local', 'international'],
    collocations: ['national park', 'national heritage', 'national level'],
  },
  {
    word: 'national park',
    base: 'national park',
    forms: ['national park', 'national parks'],
    ipa: '/ˌnæʃ.ən.əl ˈpɑːk/',
    pos: 'phrase',
    level: 'B1',
    setName: { vi: 'Môi trường và Du lịch', en: 'Environment and Travel' },
    meaning: {
      vi: 'vườn quốc gia',
      en: 'a protected area managed for nature and public enjoyment',
    },
    definition:
      'A large natural area protected by a country, where wildlife and landscapes are conserved.',
    other: {
      vi: 'Số nhiều: national parks. Nên học cả cụm để không nhầm với công viên trong thành phố.',
      en: 'Plural: national parks. Learn the phrase as a whole to distinguish it from a city park.',
    },
    example: 'Visitors must follow the rules of the national park.',
    explanation: {
      vi: 'Cụm “national park” là một đơn vị nghĩa: “vườn quốc gia”. Trong bài, đây là nơi vừa bảo tồn thiên nhiên, vừa đón khách tham quan.',
      en: '“National park” works as one meaningful phrase: a place that both protects nature and welcomes visitors.',
    },
    nuance: {
      vi: '“Nature reserve” gần nghĩa nhưng thường ưu tiên bảo tồn nghiêm ngặt hơn hoạt động tham quan.',
      en: 'A “nature reserve” is similar, though access is often more strictly limited.',
    },
    synonyms: ['protected natural area'],
    antonyms: [],
    collocations: ['visit a national park', 'national park service', 'national park entrance'],
  },
  {
    word: 'park',
    base: 'park',
    forms: ['park', 'parks', 'parked', 'parking'],
    ipa: '/pɑːk/',
    pos: 'noun',
    level: 'A2',
    setName: { vi: 'Môi trường và Du lịch', en: 'Environment and Travel' },
    meaning: { vi: 'công viên', en: 'an area of land for nature or recreation' },
    definition: 'An area of land kept for people to enjoy or for the protection of nature.',
    other: {
      vi: 'Khi là động từ, “park” có nghĩa là đỗ xe (park a car). Nghĩa đó không dùng trong đoạn này.',
      en: 'As a verb, “park” means to leave a vehicle in a place. That is not the sense used here.',
    },
    example: 'We walked through the park after lunch.',
    explanation: {
      vi: '“Park” ở đây là danh từ chỉ khu vực dành cho thiên nhiên và hoạt động tham quan, không phải động từ “đỗ xe”.',
      en: '“Park” is a noun describing an area for nature and recreation, not the verb for parking a vehicle.',
    },
    nuance: {
      vi: '“Garden” thường chỉ khu vườn trồng cây cảnh/rau và không thay thế chính xác cho “park”.',
      en: 'A “garden” is usually a cultivated space and does not directly replace “park”.',
    },
    synonyms: ['green space', 'recreation area'],
    antonyms: [],
    collocations: ['national park', 'public park', 'park entrance'],
  },
  {
    word: 'wildlife',
    base: 'wildlife',
    forms: ['wildlife'],
    ipa: '/ˈwaɪld.laɪf/',
    pos: 'noun',
    level: 'B1',
    setName: { vi: 'Môi trường và Du lịch', en: 'Environment and Travel' },
    meaning: { vi: 'động vật hoang dã', en: 'wild animals and plants living in nature' },
    definition:
      'Animals, birds, and plants living in their natural environment, not kept by humans.',
    other: {
      vi: 'Là danh từ không đếm được — không thêm “s” (dùng wildlife, không dùng wildlifes).',
      en: 'Uncountable noun — do not add “s” or “a” directly before it.',
    },
    example: 'Early morning is the best time to watch wildlife along the trail.',
    explanation: {
      vi: 'Trong cụm “watch wildlife”, từ này chỉ các loài động vật sống tự nhiên trong công viên mà khách tham quan có thể quan sát từ xa.',
      en: 'In “watch wildlife”, it refers to animals living freely in the protected area that visitors can observe.',
    },
    nuance: {
      vi: 'Khác với “pets” (thú cưng) hoặc “livestock” (gia súc nuôi trong trang trại).',
      en: 'Unlike “pets” or “livestock”, wildlife lives independently in nature.',
    },
    synonyms: ['wild animals', 'fauna'],
    antonyms: ['domestic animals'],
    collocations: ['watch wildlife', 'protect wildlife', 'wildlife habitat'],
  },
  {
    word: 'responsibility',
    base: 'responsibility',
    forms: ['responsibility', 'responsibilities'],
    ipa: '/rɪˌspɒn.səˈbɪl.ə.ti/',
    pos: 'noun',
    level: 'B1',
    setName: { vi: 'Thiên nhiên và Xã hội', en: 'Nature and Society' },
    meaning: { vi: 'trách nhiệm', en: 'a duty to take care of something' },
    definition: 'A duty to deal with or take care of someone or something so that it stays safe.',
    other: {
      vi: 'Số nhiều “responsibilities” dùng khi nói về nhiều nhiệm vụ cụ thể trong công việc.',
      en: 'The plural “responsibilities” often refers to specific duties in a job or role.',
    },
    example: 'Everyone shares a responsibility to keep the river clean.',
    explanation: {
      vi: 'Cụm “share a responsibility” nhấn mạnh cả cộng đồng khách tham quan đều có bổn phận giữ gìn không gian chung.',
      en: '“Share a responsibility” highlights a collective duty among all visitors to care for the place.',
    },
    nuance: {
      vi: 'Đi rất tự nhiên với các động từ: share, take, accept, bear responsibility.',
      en: 'Commonly paired with “share”, “take”, or “accept” rather than “do”.',
    },
    synonyms: ['duty', 'obligation'],
    antonyms: ['neglect'],
    collocations: ['share a responsibility', 'take responsibility', 'sense of responsibility'],
  },
  {
    word: 'conflict',
    base: 'conflict',
    forms: ['conflict', 'conflicts', 'conflicting'],
    ipa: '/ˈkɒn.flɪkt/',
    pos: 'noun',
    level: 'B1',
    setName: { vi: 'Thiên nhiên và Xã hội', en: 'Nature and Society' },
    meaning: { vi: 'sự xung đột, mâu thuẫn', en: 'a clash between needs or aims' },
    definition:
      'A situation in which two needs, aims, or ideas cannot easily be satisfied at the same time.',
    other: {
      vi: 'Cũng có thể chỉ xung đột vũ trang hoặc tranh cãi; không phải nghĩa của đoạn này.',
      en: 'It can also refer to armed fighting or an argument; that is not the sense used here.',
    },
    example: 'There is a conflict between wider access and protecting fragile habitats.',
    explanation: {
      vi: '“Conflict” ở đây là mâu thuẫn giữa hai mục tiêu: đón nhiều khách và bảo vệ cảnh quan tự nhiên, không nói về chiến tranh.',
      en: '“Conflict” describes competing goals—welcoming visitors versus protecting nature—not war.',
    },
    nuance: {
      vi: '“Trade-off” nhấn mạnh sự đánh đổi, còn “conflict” nhấn mạnh hai mục tiêu khó dung hòa.',
      en: '“Trade-off” stresses compromise; “conflict” stresses incompatibility between aims.',
    },
    synonyms: ['clash', 'tension'],
    antonyms: ['harmony', 'agreement'],
    collocations: ['a conflict of interest', 'resolve a conflict', 'come into conflict'],
  },
  {
    word: 'fragile',
    base: 'fragile',
    forms: ['fragile'],
    ipa: '/ˈfrædʒ.aɪl/',
    pos: 'adjective',
    level: 'B2',
    setName: { vi: 'Môi trường và Du lịch', en: 'Environment and Travel' },
    meaning: { vi: 'mong manh, dễ bị tổn hại', en: 'easily damaged or broken' },
    definition: 'Easily harmed, damaged, or upset by small changes or heavy use.',
    other: {
      vi: 'Thường thấy trên thùng hàng dễ vỡ (“Fragile — Handle with care”).',
      en: 'Often printed on boxes containing breakable items (“Fragile”).',
    },
    example: 'Coral reefs are fragile ecosystems that recover slowly.',
    explanation: {
      vi: '“Fragile landscape” mô tả cảnh quan tự nhiên rất dễ bị hư hại nếu có quá nhiều người giẫm đạp hoặc xây dựng thiếu kiểm soát.',
      en: 'A “fragile landscape” is easily harmed by heavy foot traffic or careless development.',
    },
    nuance: {
      vi: 'Với hệ sinh thái hoặc cảnh quan, “fragile” giàu sắc thái hơn “weak”.',
      en: 'For ecosystems and landscapes, “fragile” is much more natural than “weak”.',
    },
    synonyms: ['delicate', 'vulnerable'],
    antonyms: ['sturdy', 'resilient'],
    collocations: ['fragile landscape', 'fragile ecosystem', 'fragile balance'],
  },
  {
    word: 'landscape',
    base: 'landscape',
    forms: ['landscape', 'landscapes'],
    ipa: '/ˈlænd.skeɪp/',
    pos: 'noun',
    level: 'B1',
    setName: { vi: 'Môi trường và Du lịch', en: 'Environment and Travel' },
    meaning: { vi: 'cảnh quan, phong cảnh', en: 'a large area of countryside or natural scenery' },
    definition:
      'Everything you can see when you look across a large area of land, especially natural scenery.',
    other: {
      vi: 'Nghĩa bóng: “the political/digital landscape” = bối cảnh chính trị/số.',
      en: 'Figuratively, “landscape” can describe the overall situation in a field (e.g. digital landscape).',
    },
    example: 'Clear paths help protect the mountain landscape.',
    explanation: {
      vi: 'Trong câu cuối, “landscape” chỉ toàn bộ khung cảnh và địa hình tự nhiên của khu bảo tồn.',
      en: 'Here, “landscape” refers to the natural terrain and scenery of the protected area.',
    },
    nuance: {
      vi: '“Scenery” không đếm được và nhấn vào vẻ đẹp nhìn thấy; “landscape” đếm được và bao gồm cả địa hình.',
      en: '“Scenery” is uncountable and focuses on beauty; “landscape” is countable and includes terrain.',
    },
    synonyms: ['scenery', 'terrain'],
    antonyms: [],
    collocations: ['fragile landscape', 'natural landscape', 'urban landscape'],
  },
  {
    word: 'resilient',
    base: 'resilient',
    forms: ['resilient', 'resilience'],
    ipa: '/rɪˈzɪl.jənt/',
    pos: 'adjective',
    level: 'B2',
    setName: { vi: 'Kỹ năng và Tư duy', en: 'Skills and Mindset' },
    meaning: { vi: 'kiên cường, nhanh phục hồi', en: 'able to recover quickly from difficulties' },
    definition:
      'Able to become strong, healthy, or successful again after something difficult happens.',
    other: {
      vi: 'Danh từ tương ứng là “resilience” (khả năng phục hồi, sức bật).',
      en: 'The related noun is “resilience”.',
    },
    example: 'She remained resilient in the face of unexpected setbacks.',
    explanation: {
      vi: '“Resilient” mô tả con người hoặc hệ sinh thái có khả năng chịu áp lực và sớm phục hồi sau biến cố.',
      en: '“Resilient” describes people or ecosystems that withstand pressure and bounce back after hardship.',
    },
    nuance: {
      vi: 'Trái nghĩa rất hay với “fragile” khi viết bài về môi trường hoặc con người.',
      en: 'Pairs well as an opposite to “fragile” in essays about nature or personal growth.',
    },
    synonyms: ['adaptable', 'tough'],
    antonyms: ['fragile', 'vulnerable'],
    collocations: ['resilient community', 'remain resilient', 'resilient ecosystem'],
  },
];

export const INITIAL_SAVED_WORDS: readonly SavedWordRecord[] = [
  {
    word: 'resilient',
    meaning: 'kiên cường, nhanh phục hồi',
    pronunciation: '/rɪˈzɪl.jənt/',
    partOfSpeech: 'adjective',
    contextSentence: 'She remained resilient in the face of unexpected setbacks.',
    note: 'Trái nghĩa hay dùng kèm với fragile trong bài viết B2.',
    source: 'MANUAL',
    mastered: false,
  },
  {
    word: 'fragile',
    meaning: 'mong manh, dễ bị tổn hại',
    pronunciation: '/ˈfrædʒ.aɪl/',
    partOfSpeech: 'adjective',
    contextSentence:
      'There is sometimes a conflict between welcoming more people and protecting a fragile landscape.',
    note: 'Dùng cho hệ sinh thái / cảnh quan thay cho weak.',
    source: 'READING',
    mastered: true,
  },
];

export function findCatalogEntry(raw: string): CatalogEntry | null {
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  return (
    SYSTEM_CATALOG.find(
      (entry) =>
        entry.word.toLowerCase() === key ||
        entry.base.toLowerCase() === key ||
        entry.forms.some((form) => form.toLowerCase() === key),
    ) ?? null
  );
}
