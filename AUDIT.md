# BeatGen — Audit & Evaluation

*Datum: [Current Date]*

Dieses Dokument fasst die Ergebnisse der Prüfung der Usability, UI/UX, Funktionalität und der Generierungslogik (Pattern-Engine) von BeatGen in Bezug auf die intendierte Nutzung als "prozeduraler Echtzeit-MIDI-Pattern-Generator" zusammen.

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
* **Play-Button Status bei "External Clock"**: Zwar ist der Play-Button bei MIDI-Sync (External Clock) deaktiviert, allerdings könnte der Tooltip ("Waiting for Clock" / "External Transport Active") prominenter als Text im UI (z. B. auf oder direkt neben dem Button) stehen, da Nutzer bei "disabled" Buttons oft denken, die App sei abgestürzt.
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
* **Akkordbildung (`Chord Mode`)**:
  * Die Intervalle im `Chord Mode` (2-Note: +7, 3-Note: +4, +7) sind absolut festgelegt (Major 3rd, Perfect 5th). Das führt bei dunklen Skalen (Minor/Phrygian) dazu, dass der Synthesizer dur-artige Akkorde (+4 Halbtöne) über einer moll-artigen Bassline spielt, was dissonant klingen kann. *Vorschlag: Der `Chord Mode` sollte sich der aktuellen Skala (durch Darkness bestimmt) anpassen und skalen-eigene Terzen (diatonisch, also +3 oder +4 je nach Stufe) berechnen.*
* **Noten-Mittelwert-Bildung beim Mixen (`mixMelodicStep`)**:
  * Es wird ein simpler Durchschnittswert (`Math.round(weightedNote / totalWeight)`) der MIDI-Noten über alle aktiven Genres gebildet. Zwar wird die Note später im `MoodProcessor` (`applyDarkness`) auf die Skala gezwungen ("clamped" / "snapped"), aber der Zwischenschritt kann zu unvorhersehbaren Melodiesprüngen führen, wenn z. B. Hip-Hop (tiefe Note) mit Trance (hohe Note) gemischt wird. *Vorschlag: Ein gewichteter "Winner-takes-all" pro Step für die Melodie (welches Genre steuert *diesen* Step bei?) ist oft musikalischer als das Rechnen eines Mittelwerts der Tonhöhe.*
* **Fest codierte Root-Noten**:
  * In `applyDarkness` werden `bassRoot` und `synthRoot` stark durch das dominierende Genre (`getDominantGenre(genreWeights)`) diktiert. Das schränkt die Freiheit ein, z.B. einen Trance-Synth in C zu spielen, wenn der Mix plötzlich leicht in Richtung House (z.B. in G) kippt, was einen unmotivierten Tonartwechsel provozieren könnte.
* **Weirdness-Mutation**:
  * `applyWeirdness` shiftet Noten zufällig um ±3 Halbtöne (`Math.round((rng() - 0.5) * 7)`). Da dies nach dem Skalen-Snap passiert, können tonartfremde Noten entstehen. (Manche finden genau das "weird", aber es kann live manchmal eher "falsch" als "komplex" klingen).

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