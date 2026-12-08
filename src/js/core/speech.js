// Voice commands (speechSynthesis). Commands are spoken in English (Turkish if a Turkish voice is selected).

export class Speech {
  constructor() {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.voices = [];
    this.voiceURI = 'auto';
    this.rate = 1.05;
    this.volume = 0.8;
    this.enabled = true;
    this.onvoices = null;
    if (this.synth) {
      const load = () => {
        this.voices = this.synth.getVoices();
        if (this.onvoices) this.onvoices(this.voices);
      };
      load();
      this.synth.addEventListener?.('voiceschanged', load);
    }
  }

  /** Selected (or automatic) voice; automatic picks en (local) > en > first voice */
  voice() {
    if (!this.voices.length) return null;
    if (this.voiceURI !== 'auto') {
      const v = this.voices.find((x) => x.voiceURI === this.voiceURI);
      if (v) return v;
    }
    return (
      this.voices.find((v) => /^en/i.test(v.lang) && v.localService) ||
      this.voices.find((v) => /^en/i.test(v.lang)) ||
      this.voices[0]
    );
  }

  /** Command language: 'tr' if the selected voice is Turkish, otherwise 'en' */
  lang() {
    const v = this.voice();
    return v && /^tr/i.test(v.lang) ? 'tr' : 'en';
  }

  hasEnglish() {
    return this.voices.some((v) => /^en/i.test(v.lang));
  }

  say(text) {
    if (!this.enabled || !this.synth || !text) return;
    this.synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = this.voice();
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = this.rate;
    u.volume = this.volume;
    this.synth.speak(u);
  }

  /** Speaks a combination: ["1","2","SR"] -> "one, two, slip right" */
  sayCombo(codes, moves) {
    const lang = this.lang();
    const words = codes.map((c) => moves[c]?.say?.[lang] || c);
    this.say(words.join(', '));
  }

  cancel() {
    this.synth?.cancel();
  }
}
