/** Short vendor blurbs shown inside each "Advanced Configuration" panel in Voice & Models.
 *
 *  Keyed by the provider ids the backend registries actually serve from `/api/providers`
 *  (see the llm/stt/tts registry modules under backend/app/providers). Deliberately not a
 *  catalogue of every model on the market — an id with no adapter would render a dropdown
 *  entry that raises ProviderNotConfigured the moment a real call picked it.
 */
export const PROVIDER_NOTES: Record<string, { title: string; body: string }> = {
  // LLM
  "openai-gpt-4o": {
    title: "OpenAI GPT-4o configuration",
    body: "Flagship multimodal model. Strongest general reasoning of the configured options, at the highest cost and latency per turn.",
  },
  "openai-gpt-4o-mini": {
    title: "OpenAI GPT-4o mini configuration",
    body: "Cost-efficient sibling of GPT-4o. The usual default for high-volume calling where per-turn latency matters more than depth.",
  },
  "gemini-2.5-flash": {
    title: "Google Gemini Flash configuration",
    body: "Low-latency Gemini tier. Resolved through the '-latest' alias, so it tracks Google's current Flash model rather than pinning a version that gets deprecated.",
  },
  "claude-sonnet-5": {
    title: "Anthropic Claude Sonnet 5 configuration",
    body: "Strong instruction-following and the most reliable at staying inside a scripted conversation flow. Good fit for compliance-sensitive scripts.",
  },

  // STT
  "sarvam-saaras-v3": {
    title: "Sarvam Saaras v3 configuration",
    body: "Real-time speech-to-text for 22 Indian languages with multiple output modes including transcription, translation, and code-mixing.",
  },
  "openai-gpt-4o-transcribe": {
    title: "OpenAI GPT-4o Transcribe configuration",
    body: "High-accuracy transcription with strong punctuation and formatting. Higher latency than the mini tier.",
  },
  "openai-mini-transcribe": {
    title: "OpenAI Mini Transcribe configuration",
    body: "Faster, cheaper transcription. Accuracy drops on heavy accents and code-mixed speech relative to the full model.",
  },
  "google-stt": {
    title: "Google STT configuration",
    body: "Broad language coverage with automatic language detection.",
  },
  "inworld-stt-1": {
    title: "Inworld STT 1 configuration",
    body: "Streaming speech-to-text tuned for conversational turn-taking.",
  },

  // TTS
  "openai-tts": {
    title: "OpenAI TTS configuration",
    body: "Natural-sounding voices with consistent pacing. Speaking rate and temperature apply where the provider supports them.",
  },
  elevenlabs: {
    title: "ElevenLabs configuration",
    body: "Highest voice fidelity of the configured providers, with fine-grained control over delivery. Cost per character is correspondingly higher.",
  },
  "elevenlabs-v3": {
    title: "ElevenLabs v3 Conversational configuration",
    body: "ElevenLabs' expressive realtime model (about 165 ms median per their docs). Understands audio tags such as [sighs] when the Expressive voice switch is on. Speed and most voice settings are ignored by this model; Indian languages are listed as supported, but check Hindi, Bangla and Odia on a real call.",
  },
  "elevenlabs-v4": {
    title: "ElevenLabs v4 Turbo configuration",
    body: "ElevenLabs' newest realtime model (about 100 ms median per their docs, 90+ languages including Hindi, Bangla, Tamil and Odia). Understands audio tags such as [sighs] when the Expressive voice switch is on. Speed and most voice settings are ignored by this model. Tag support for the Turbo variant is not spelled out in their docs, so check expression and the Indian languages on a real call.",
  },
  "inworld-tts-2": {
    title: "Inworld TTS 2 configuration",
    body: "Inworld's newest model: understands delivery descriptions, sounds like [sigh] and pauses when the Expressive voice switch is on. The temperature setting does not apply to this model. Test each language before moving a client.",
  },
  "fish-audio-s2": {
    title: "Fish Audio S2.1 Pro configuration",
    body: "Expressive voices: understands free-form cues such as [sighing] or [very empathetic] when the Expressive voice switch is on. Billed per byte of text, so Hindi and Bengali cost about three times as much per character as English. Pick a voice by its Fish voice id (fish.audio/m/<id>); Odia, Malayalam and Assamese are not confirmed. Check Fish's commercial terms before using it with clients.",
  },
  "sarvam-bulbul-v4": {
    title: "Sarvam Bulbul v4 Flash configuration",
    body: "Sarvam's newest model. It has no emotion tags: the style is part of the voice you pick (for example ritu_hi_customer_warm or ratan_hi_customer_expressive). Hindi, English, Hindi-English, Bengali and a few other languages have voices; Odia, Malayalam and Assamese do not.",
  },
};

/** Language hints for STT — BCP-47-ish codes matching what the Indian-language providers accept. */
export const STT_LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "en-IN", label: "English (India)" },
  { value: "hi", label: "Hindi" },
  { value: "bn", label: "Bangla" },
  { value: "mr", label: "Marathi" },
  { value: "ta", label: "Tamil" },
  { value: "te", label: "Telugu" },
  { value: "kn", label: "Kannada" },
  { value: "ml", label: "Malayalam" },
  { value: "gu", label: "Gujarati" },
  { value: "pa", label: "Punjabi" },
  { value: "or", label: "Odia" },
  { value: "as", label: "Assamese" },
  { value: "ur", label: "Urdu" },
  { value: "ar", label: "Arabic" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
];

/** Delivery styles a TTS provider can be steered toward, where the voice supports it. */
export const TTS_EMOTION_OPTIONS = [
  { value: "neutral", label: "Neutral" },
  { value: "happy", label: "Happy" },
  { value: "excited", label: "Excited" },
  { value: "enthusiastic", label: "Enthusiastic" },
  { value: "calm", label: "Calm" },
  { value: "empathetic", label: "Empathetic" },
  { value: "serious", label: "Serious" },
  { value: "apologetic", label: "Apologetic" },
  { value: "confident", label: "Confident" },
  { value: "friendly", label: "Friendly" },
];
