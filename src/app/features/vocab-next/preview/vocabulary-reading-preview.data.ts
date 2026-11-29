export interface ContextWord {
  id: number;
  word: string;
  meaningVi: string;
  meaningEn: string;
  explanationVi: string;
  explanationEn: string;
}

// Original editorial samples for the isolated UI sandbox, not generated live or catalog seeds.
export const CONTEXT_WORDS: readonly ContextWord[] = [
  {
    id: 1,
    word: 'route',
    meaningVi: 'tuyến đường, lộ trình',
    meaningEn: 'the way you take to get somewhere',
    explanationVi:
      '“Route” là lộ trình được chọn; câu kế tiếp giải thích vì sao nhóm chọn đường đi đó.',
    explanationEn: 'A “route” is the way chosen for a trip; the next sentence explains the choice.',
  },
  {
    id: 2,
    word: 'supplies',
    meaningVi: 'đồ dùng, vật dụng dự trữ',
    meaningEn: 'things you need for a trip or activity',
    explanationVi:
      '“Supplies” là danh từ số nhiều chỉ đồ dùng cần thiết. “Our supplies” và “extra supplies” đều nói về vật dụng cho chuyến đi.',
    explanationEn:
      '“Supplies” is a plural noun for things needed on a trip. Both “our supplies” and “extra supplies” fit this meaning.',
  },
  {
    id: 3,
    word: 'journey',
    meaningVi: 'chuyến đi, hành trình',
    meaningEn: 'the act of travelling from one place to another',
    explanationVi: 'Ở đây nói về quá trình di chuyển, không phải nơi đến hay đường đi cụ thể.',
    explanationEn:
      'This describes the experience of travelling, rather than a place or a particular path.',
  },
  {
    id: 4,
    word: 'shelter',
    meaningVi: 'chỗ trú, nơi che mưa nắng',
    meaningEn: 'a place that protects you from bad weather',
    explanationVi: 'Căn nhà giúp cả nhóm tránh mưa; “find shelter” là tìm chỗ trú.',
    explanationEn:
      'The building protects the travellers from the rain; “find shelter” means find protection.',
  },
  {
    id: 5,
    word: 'exhausted',
    meaningVi: 'kiệt sức, rất mệt',
    meaningEn: 'extremely tired',
    explanationVi: 'Đây là tính từ diễn tả cảm giác sau nhiều giờ đi bộ, phù hợp với “felt/were”.',
    explanationEn: 'This adjective describes how the travellers felt after hours of walking.',
  },
  {
    id: 6,
    word: 'destination',
    meaningVi: 'điểm đến',
    meaningEn: 'the place you are travelling to',
    explanationVi: 'Ngôi làng/thị trấn là nơi chuyến đi kết thúc, nên dùng “destination”.',
    explanationEn:
      'The village or town is where the trip ends, so it is the travellers’ destination.',
  },
];

export const CONTEXT_PASSAGES = {
  A2: {
    title: 'A walk worth taking',
    paragraphs: [
      'Last Saturday, my sister and I planned a [1] to a small village by the lake. We chose a path beside the river instead of the main road. Before leaving, we packed our [2]: some bread, two bottles of water and a paper map. The village was only a few kilometres away, so we decided to walk.',
      'Our [3] began under a clear blue sky. We stopped to watch birds and take photos of the old bridge. Then dark clouds appeared, and heavy rain started. Luckily, we found [4] in a little café. The owner welcomed us and brought us hot tea while we waited for the rain to stop.',
      'When we finally reached the village, we were [5], but we were happy to be there. Our [6] was even prettier than the pictures. We ate lunch by the lake and agreed to take the bus home.',
    ],
  },
  B1: {
    title: 'The path we almost missed',
    paragraphs: [
      'On the morning of our coastal hike, Maya suggested changing our [1]. The main road would have been quicker, but a narrow path along the cliffs promised a better view. We checked the weather, bought a few extra [2] at the village shop and set off before the streets became busy. Neither of us expected that small decision to become the best part of our weekend.',
      'For the first hour, the [3] was easy. We followed the sound of the sea, stopping whenever a fishing boat appeared below us. Then the wind changed and rain swept across the cliffs. Rather than continue on the slippery path, we found [4] in an old stone hut. Inside, a handwritten map showed a safer path through the fields. We waited until the rain had passed before following it.',
      'By late afternoon, we felt [5], but the clouds had lifted. From the last hill, we could finally see our [6]: a quiet harbour town with a row of colourful houses. We arrived too late for the market, yet neither of us regretted the slower walk. Sometimes the unexpected part of a trip is the part you remember most.',
    ],
  },
} as const;
