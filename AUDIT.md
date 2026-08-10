# BeatGen — Audit & Evaluation

*Letzte Aktualisierung: 2026-08-10 (Phase D deployed)*

✅ = Gefixt | ⚠️ = In Planung | ❌ = Noch offen

Dieses Dokument fasst die Ergebnisse der Prüfung der Usability, UI/UX, Funktionalität und der Generierungslogik (Pattern-Engine) von BeatGen in Bezug auf die intendierte Nutzung als "prozeduraler Echtzeit-MIDI-Pattern-Generator" zusammen.

**Phase D (2026-08-10):** Drum-Mix vollständig überarbeitet. Velocity-Scaling pro Instrument, Drum-Weights steuern jetzt Velocity (nicht nur Probability), Default-Weights angepasst. Kick dominiert out-of-the-box. Details: `HANDOVER.md` → Phase D.

## 1. Usability, UI und UX

### 1.1 Positives
* **Dark Theme & Ästhetik**: Das "Glass-Morphism" UI mit dunklen Tönen und leuchtenden Akzenten (Neon Glow) ist ideal für Studio- und Bühnenumgebungen (Live-Einsatz). Es lenkt nicht ab, aber Bedienelemente sind klar erkennbar.
* **Layout & Übersichtlichkeit**:
  * Auf Desktop-Bildschirmen wird der Platz sinnvoll genutzt (globale Parameter oben/seitlich, Track-Parameter in klar abgegrenzten Panels).
  * Auf mobilen Geräten funktioniert das responsiv (stacked design) hervorragend. Die Bedienflächen sind groß genug für Touch-Eingaben ("Touch-optimiert").
* **Interaktionsdesign (Knobs & Slider)**:
  * Die Drehencoder (Knobs) erlauben flüssiges Steuern der Moods.
  * Dass Track-spezifische Settings die globalen Settings "erben" ("Auto" / null-Wert), visuell aber leicht ausgegraut dargestellt werden und per Doppelklick zurückgesetzt werden können, ist ein exzellentes UX-Pattern für komplexe Hierarchien.
* **Visuelles Feedback**: Die 16-Step LED-Leiste in der TransportBar gibt dem Nutzer sofortiges visuelles Feedback über den Takt (16tel Noten) und die aktuelle Abspielposition.

### 1.2 Verbesserungsvorschläge (UI/UX)
* **Discoverability des "Auto/Inherit" Features**: Dass ein Doppelklick auf einen Track-Knob diesen wieder in den "Auto"-Modus versetzt (Global erbt), ist extrem nützlich, aber vielleicht nicht sofort intuitiv. Ein kleines Info-Icon (Tooltip) oder ein winziger "Reset"-Button neben dem Knob könnte helfen.
* **Visuelle Korrelation zwischen Genre-Mix und Pattern**: Derzeit sieht man nicht, welche *konkreten* Steps gerade durch welches Genre beigesteuert wurden. Eine optionale farbliche Kodierung der aufleuchtenden Steps in der LED-Leiste entsprechend der dominantesten Genre-Farbe könnte ein spaßiges Feature sein.
* **Play-Button Status bei "External Clock"**: ✅ Gefixt (Phase A3). Status-Label unter dem Play-Button mit klarem Text: "Waiting for Clock" (lila), "Ext Clock Active" (lila), "Ext Transport" (orange).
* **Erreichbarkeit der Mute/Solo Buttons**: Im Live-Einsatz sind Mute/Solo extrem wichtig. Diese könnten auf mobilen Geräten im zugeklappten Track-Header noch etwas breiter/größer gestaltet werden, um Fehlklicks ("Fat-Finger-Problem") zu vermeiden.

---

## 2. Bewertung der Generierungslogik

Die Engine basiert auf einer Pipeline-Architektur: `GenreMixer` -> `MoodProcessor` -> `Swing/Velocity` -> `MidiMapper`. Der deterministische Ansatz (Seed-basiert) ist für dieses Tool eine absolute Stärke, da Patterns reproduzierbar (Presets) und kontrolliert mutierbar bleiben.

### 2.1 Positives / Stärken
* **Gewichteter Template-Mix (`GenreMixer`)**: Das Interpolieren der Step-Wahrscheinlichkeiten zwischen verschiedenen Genres liefert oft viel organischere Ergebnisse als starres Umschalten. Das "Averaging" (Durchschnittsbildung) von Notenwerten (`mixMelodicStep`) aus gewichteten Quellen erzeugt spannende Hybrid-Riffs.
* **Orthogonale Seed-Mutationen**: Die Nutzung von Primzahlen (`104729` für `patternNonce`, `7919` für `mutationCount`) als Seed-Offsets ist eine brillante Lösung. Sie stellt sicher, dass "Next Pattern" (global) und "Mutate" (pro Track) unabhängig voneinander iterieren und sich musikalisch kohärent anfühlen.
* **Mood Processing als Layer**:
  * Dass Parameter wie *Darkness* musikalisch Sinn ergeben (Major -> Minor -> Phrygian) und nicht einfach nur "tiefere Oktaven" erzwingen. Die Funktion sucht den nächstgelegenen Ton in der passenden Skala.
  * *Complexity* fügt Ghost-Notes, Offbeat-Kicks (Polyrhythmik) und Passing Tones logisch hinzu.
  * Das Trennen von Note-Probability (`Density`) und Velocity/Instrument-Auswahl (`Energy`) ergibt viel musikalischere Resultate als ein einziger "Busy"-Regler.
* **Echte Gate-Time**: Die korrekte Berechnung von Legato/Staccato in ms anstelle von aneinandergereihten Steps erlaubt expressivere Basslines und Chords.

### 2.2 Schwächen & Optimierungspotenzial in der Logik
* **Akkordbildung (`Chord Mode`)**: ✅ Gefixt (Phase A1). `getDiatonicChordIntervals()` in `scales.js` — diatonische Terzen aus der Skala: Major→+4, Minor/Phrygian→+3, Pentatonik korrekt erkannt.
* **Noten-Mittelwert-Bildung beim Mixen (`mixMelodicStep`)**: ❌ Absichtlich so gelassen. Winner-takes-all würde die organischen Hybrid-Riffs killen. Das Averaging IST der Hybrid-Mix — wurde im Audit Positiv-Sektion 2.1 gelobt.
* **Fest codierte Root-Noten**: ❌ Wird durch Key/Scale Lock (geplantes Feature) obsolet. Erst dann anfassen.
* **Weirdness-Mutation**: ✅ Gefixt (Phase A2). Skalen-bewusste Weirdness: Mutationen arbeiten auf Skalen-Degrees (±1 oder ±2 Stufen) statt Halbtönen. Keine tonartfremden Noten mehr.

---

## 3. Generelle Vorschläge zur Verbesserung

1. **Diatonische Akkorde (Smart Chords)**:
   Die Engine sollte bei aktiven Chords (3-Note) prüfen, ob die Terz eine große oder kleine Terz sein muss, um in der vom `MoodProcessor` berechneten Skala (`scaleName`) zu bleiben.

2. **MIDI-Mapping Erweiterungen (CC-Automatisierung)**:
   Der Generator ist toll für Notes. Ein logischer nächster Schritt wäre, dass BeatGen auch MIDI Control Change (CC) LFOs oder "Procedural Automation" sendet (z.B. Filter Cutoff auf CC74 modulieren), basierend auf dem "Groove"- oder "Energy"-Parameter.

3. **Tonarten-Lock (Key/Scale Lock)**:
   Obwohl `Darkness` eine clevere Art ist, die Skala zu wählen, wünschen sich professionelle Nutzer im Live-Jam oft die Möglichkeit, die Root-Note (z.B. "D") und Skala ("Minor") *hart festzulegen*, damit der BeatGen harmonisch garantiert zum Rest der Hardware (die vielleicht einen festen Arpeggiator hat) passt. Ein Master-Key-Selector wäre ein wertvolles Upgrade.

4. **Visuelles "Snapshot"-Morphing (Presets)**:
   Zwischen zwei Presets in Echtzeit stufenlos interpolieren zu können ("Morph"-Fader, ähnlich wie bei Elektron-Geräten), würde den performativen Aspekt der Web-App weiter steigern, da die Parameter dank der durchgehenden 0-100 Skalierung sehr gut interpolierbar sind.

5. **Erweiterte Mute-Gruppen / Breakdowns**:
   Ein globaler "Breakdown"-Button (Drop / Build-Up), der z.B. temporär alle Kicks entfernt und die Snare-Roll-Wahrscheinlichkeit erhöht, könnte die Live-Nutzung als interaktives Performance-Tool noch dynamischer machen.