// Public catalog: https://ai.google.dev/gemini-api/docs/speech-generation#voices
// Discovery hints only; an exact model/voice probe is still required before saving.
export interface AiVoiceOption {
  id: string;
  name: string;
  language: string;
  description: string;
}
export const GEMINI_PREBUILT_VOICES: AiVoiceOption[] = [
  'Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede',
  'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba',
  'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar',
  'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi',
  'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat',
].map((id) => ({ id, name: id, language: '', description: '' }));
