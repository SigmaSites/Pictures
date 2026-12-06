// ============================================================
//  MUSIK-MOD für Sandboxels
//  Kategorie "musik": Noten, Schlagzeug, Bass, Taktgeber,
//  Melodie-Box und Klang-Kugeln.
//
//  So geht's: Töne werden durch STROM ausgelöst.
//  - Noten-Blöcke neben/auf Draht legen und Strom (Blitz, Batterie,
//    Taktgeber) anlegen -> sie spielen.
//  - Taktgeber geben regelmäßig Impulse an Nachbarn ab.
//  - Klang-Kugeln fallen wie Sand und "schlagen" jeden Block an,
//    den sie berühren.
//  - Beim Platzieren eines Blocks hörst du eine kurze Vorschau.
// ============================================================

(function () {
    // ---------- Audio-Grundlagen ----------
    var ctx = null, master = null, noiseBuf = null;
    var activeVoices = 0;
    var MAX_VOICES = 24;
    var lastPlayed = {};

    function initAudio() {
        if (!ctx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return false;
            ctx = new AC();
            var comp = ctx.createDynamicsCompressor();
            master = ctx.createGain();
            master.gain.value = 0.35;
            master.connect(comp);
            comp.connect(ctx.destination);
            // Rauschen für Snare / Hi-Hat
            var len = ctx.sampleRate;
            noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
            var d = noiseBuf.getChannelData(0);
            for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        }
        if (ctx.state === "suspended") ctx.resume();
        return true;
    }

    // Verhindert Dauerfeuer desselben Tons
    function throttled(key, ms) {
        var now = performance.now();
        if (lastPlayed[key] && now - lastPlayed[key] < ms) return true;
        lastPlayed[key] = now;
        return false;
    }

    function voiceStart() { activeVoices++; }
    function voiceEnd(node) {
        node.onended = function () { activeVoices = Math.max(0, activeVoices - 1); };
    }

    // Klavierähnlicher Ton
    function playNote(freq, key) {
        if (!initAudio() || activeVoices >= MAX_VOICES) return;
        if (throttled(key, 60)) return;
        var t = ctx.currentTime;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        g.connect(master);

        var o1 = ctx.createOscillator();
        o1.type = "triangle";
        o1.frequency.value = freq;
        var o2 = ctx.createOscillator();
        o2.type = "sine";
        o2.frequency.value = freq * 2;
        var g2 = ctx.createGain();
        g2.gain.value = 0.25;
        o1.connect(g);
        o2.connect(g2); g2.connect(g);

        voiceStart();
        o1.start(t); o2.start(t);
        o1.stop(t + 1.25); o2.stop(t + 1.25);
        voiceEnd(o1);
    }

    // Bass (Sägezahn mit Tiefpass)
    function playBass(freq, key) {
        if (!initAudio() || activeVoices >= MAX_VOICES) return;
        if (throttled(key, 80)) return;
        var t = ctx.currentTime;
        var o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = freq;
        var f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.setValueAtTime(900, t);
        f.frequency.exponentialRampToValueAtTime(150, t + 0.4);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.6, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(f); f.connect(g); g.connect(master);
        voiceStart();
        o.start(t); o.stop(t + 0.55);
        voiceEnd(o);
    }

    function playKick() {
        if (!initAudio() || activeVoices >= MAX_VOICES) return;
        if (throttled("kick", 80)) return;
        var t = ctx.currentTime;
        var o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.9, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(g); g.connect(master);
        voiceStart();
        o.start(t); o.stop(t + 0.32);
        voiceEnd(o);
    }

    function noiseHit(filterType, freq, dur, vol, key) {
        if (!initAudio() || activeVoices >= MAX_VOICES) return;
        if (throttled(key, 50)) return;
        var t = ctx.currentTime;
        var s = ctx.createBufferSource();
        s.buffer = noiseBuf;
        var f = ctx.createBiquadFilter();
        f.type = filterType;
        f.frequency.value = freq;
        var g = ctx.createGain();
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(f); f.connect(g); g.connect(master);
        voiceStart();
        s.start(t); s.stop(t + dur + 0.02);
        voiceEnd(s);
    }

    function playSnare() {
        noiseHit("highpass", 1500, 0.2, 0.7, "snare");
        if (!ctx) return;
        var t = ctx.currentTime;
        var o = ctx.createOscillator();
        o.type = "triangle";
        o.frequency.setValueAtTime(220, t);
        o.frequency.exponentialRampToValueAtTime(120, t + 0.1);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.4, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        o.connect(g); g.connect(master);
        o.start(t); o.stop(t + 0.14);
    }

    function playHat() {
        noiseHit("highpass", 7000, 0.06, 0.35, "hat");
    }

    // ---------- Hilfsfunktionen für Pixel ----------
    var TICK_GAP = 4;

    // Wird ausgelöst, sobald ein Pixel Strom bekommt
    function triggerOnCharge(pixel, playFn) {
        if (pixel.charge && !pixel.snd) {
            pixel.snd = pixelTicks;
            playFn(pixel);
        } else if (!pixel.charge && pixel.snd && pixelTicks - pixel.snd > TICK_GAP) {
            pixel.snd = 0;
        }
    }

    function chargeNeighbors(pixel) {
        for (var i = 0; i < adjacentCoords.length; i++) {
            var x = pixel.x + adjacentCoords[i][0];
            var y = pixel.y + adjacentCoords[i][1];
            if (!isEmpty(x, y, true)) {
                var p = pixelMap[x][y];
                if (p && elements[p.element] && elements[p.element].conduct && !p.charge && !p.chargeCD) {
                    p.charge = 1;
                }
            }
        }
    }

    // ---------- Noten ----------
    var notes = [
        { id: "note_c",  name: "Note C",  freq: 261.63, color: "#ff4d4d" },
        { id: "note_d",  name: "Note D",  freq: 293.66, color: "#ff944d" },
        { id: "note_e",  name: "Note E",  freq: 329.63, color: "#ffe14d" },
        { id: "note_f",  name: "Note F",  freq: 349.23, color: "#8cff4d" },
        { id: "note_g",  name: "Note G",  freq: 392.00, color: "#4dffb8" },
        { id: "note_a",  name: "Note A",  freq: 440.00, color: "#4dc3ff" },
        { id: "note_h",  name: "Note H",  freq: 493.88, color: "#7a4dff" },
        { id: "note_c2", name: "Note C (hoch)", freq: 523.25, color: "#e04dff" }
    ];

    notes.forEach(function (n) {
        elements[n.id] = {
            name: n.name,
            color: n.color,
            behavior: behaviors.WALL,
            category: "musik",
            state: "solid",
            conduct: 1,
            density: 2000,
            desc: "Spielt den Ton " + n.name.replace("Note ", "") + ", wenn Strom anliegt.",
            onPlace: function () { playNote(n.freq, n.id); },
            tick: function (pixel) {
                triggerOnCharge(pixel, function () { playNote(n.freq, n.id); });
            }
        };
    });

    // ---------- Bass ----------
    elements.bass_block = {
        name: "Bass-Block",
        color: "#5b3a1e",
        behavior: behaviors.WALL,
        category: "musik",
        state: "solid",
        conduct: 1,
        density: 2000,
        desc: "Tiefer Basston bei Strom.",
        onPlace: function () { playBass(82.41, "bass"); },
        tick: function (pixel) {
            triggerOnCharge(pixel, function () { playBass(82.41, "bass"); });
        }
    };

    // ---------- Schlagzeug ----------
    elements.drum_kick = {
        name: "Bassdrum",
        color: "#3d3d3d",
        behavior: behaviors.WALL,
        category: "musik",
        state: "solid",
        conduct: 1,
        density: 2000,
        desc: "Bassdrum bei Strom.",
        onPlace: playKick,
        tick: function (pixel) { triggerOnCharge(pixel, playKick); }
    };
    elements.drum_snare = {
        name: "Snare",
        color: "#bdbdbd",
        behavior: behaviors.WALL,
        category: "musik",
        state: "solid",
        conduct: 1,
        density: 2000,
        desc: "Snare-Drum bei Strom.",
        onPlace: playSnare,
        tick: function (pixel) { triggerOnCharge(pixel, playSnare); }
    };
    elements.drum_hat = {
        name: "Hi-Hat",
        color: "#e6c84a",
        behavior: behaviors.WALL,
        category: "musik",
        state: "solid",
        conduct: 1,
        density: 2000,
        desc: "Hi-Hat bei Strom.",
        onPlace: playHat,
        tick: function (pixel) { triggerOnCharge(pixel, playHat); }
    };

    // ---------- Melodie-Box: "Ode an die Freude" ----------
    var C4 = 261.63, D4 = 293.66, E4 = 329.63, F4 = 349.23, G4 = 392.00;
    var melody = [
        E4, E4, F4, G4, G4, F4, E4, D4, C4, C4, D4, E4, E4, D4, D4,
        E4, E4, F4, G4, G4, F4, E4, D4, C4, C4, D4, E4, D4, C4, C4
    ];
    elements.melodie_box = {
        name: "Melodie-Box",
        color: "#ff69b4",
        behavior: behaviors.WALL,
        category: "musik",
        state: "solid",
        conduct: 1,
        density: 2000,
        desc: "Spielt bei jedem Stromimpuls den nächsten Ton von 'Ode an die Freude'.",
        onPlace: function () { playNote(E4, "melodie"); },
        tick: function (pixel) {
            if (pixel.step === undefined) pixel.step = 0;
            triggerOnCharge(pixel, function () {
                playNote(melody[pixel.step % melody.length], "melodie" + pixel.x + "_" + pixel.y);
                pixel.step = (pixel.step + 1) % melody.length;
            });
        }
    };

    // ---------- Taktgeber ----------
    function makeClock(id, name, color, interval, desc) {
        elements[id] = {
            name: name,
            color: color,
            behavior: behaviors.WALL,
            category: "musik",
            state: "solid",
            density: 2000,
            desc: desc,
            tick: function (pixel) {
                if (pixelTicks % interval === 0) chargeNeighbors(pixel);
            }
        };
    }
    makeClock("takt_langsam", "Takt (langsam)", "#2f6f2f", 30, "Sendet etwa jede Sekunde einen Stromimpuls an leitende Nachbarn.");
    makeClock("takt_mittel",  "Takt (mittel)",  "#3f9f3f", 15, "Sendet etwa alle halbe Sekunde einen Stromimpuls.");
    makeClock("takt_schnell", "Takt (schnell)", "#5fdf5f", 7,  "Sendet sehr schnell Stromimpulse.");

    // ---------- Klang-Kugel ----------
    elements.klang_kugel = {
        name: "Klang-Kugel",
        color: ["#ffd700", "#ffec80", "#ffbf00"],
        behavior: behaviors.POWDER,
        category: "musik",
        state: "solid",
        density: 1500,
        desc: "Fällt wie Sand und schlägt jeden Musik-Block an, den sie berührt. Verschwindet danach.",
        tick: function (pixel) {
            for (var i = 0; i < adjacentCoords.length; i++) {
                var x = pixel.x + adjacentCoords[i][0];
                var y = pixel.y + adjacentCoords[i][1];
                if (!isEmpty(x, y, true)) {
                    var p = pixelMap[x][y];
                    if (p && p !== pixel && elements[p.element] && elements[p.element].category === "musik"
                        && elements[p.element].conduct && !p.charge && !p.chargeCD) {
                        p.charge = 1;
                        deletePixel(pixel.x, pixel.y);
                        return;
                    }
                }
            }
        }
    };

    // ---------- Hintergrundmusik ----------
    // Gleicher Klang wie die Blöcke (weiches Klavier, Bass, leichter Beat),
    // spielt als Endlosschleife: C – Am – F – G
    var bgOn = false;   // Synth-Hintergrundmusik ist optional (Schalter-Block)
    var bgTimer = null, bgNext = 0, bgStep = 0, bgGain = null;
    var BG_STEP = 60 / 90 / 2;          // 90 BPM, Achtelnoten
    var BG_LOOKAHEAD = 1.5;

    var bgChords = [
        { notes: [261.63, 329.63, 392.00], bass: 130.81 },   // C
        { notes: [220.00, 261.63, 329.63], bass: 110.00 },   // Am
        { notes: [174.61, 220.00, 261.63], bass: 87.31 },    // F
        { notes: [196.00, 246.94, 293.66], bass: 98.00 }     // G
    ];
    var bgPattern = [0, 1, 2, 3, 2, 1, 2, 1];   // Index im Akkord (3 = hohe Oktave)

    function bgOut() {
        if (!bgGain) {
            bgGain = ctx.createGain();
            bgGain.gain.value = 0.4;
            bgGain.connect(master);
        }
        return bgGain;
    }

    function bgNote(freq, t, dur, vol) {
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        g.connect(bgOut());
        var o1 = ctx.createOscillator();
        o1.type = "triangle";
        o1.frequency.value = freq;
        var o2 = ctx.createOscillator();
        o2.type = "sine";
        o2.frequency.value = freq * 2;
        var g2 = ctx.createGain();
        g2.gain.value = 0.25;
        o1.connect(g);
        o2.connect(g2); g2.connect(g);
        o1.start(t); o2.start(t);
        o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
    }

    function bgBass(freq, t) {
        var o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = freq;
        var f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.setValueAtTime(500, t);
        f.frequency.exponentialRampToValueAtTime(120, t + 0.5);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
        o.connect(f); f.connect(g); g.connect(bgOut());
        o.start(t); o.stop(t + 0.75);
    }

    function bgKick(t) {
        var o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(120, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.5, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g); g.connect(bgOut());
        o.start(t); o.stop(t + 0.27);
    }

    function bgHat(t) {
        var s = ctx.createBufferSource();
        s.buffer = noiseBuf;
        var f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 7500;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        s.connect(f); f.connect(g); g.connect(bgOut());
        s.start(t); s.stop(t + 0.07);
    }

    function bgPlayStep(step, t) {
        var chord = bgChords[Math.floor(step / 8) % 4];
        var inBar = step % 8;
        var idx = bgPattern[inBar];
        var freq = idx === 3 ? chord.notes[0] * 2 : chord.notes[idx];
        bgNote(freq, t, 1.1, 0.28);
        if (inBar === 0 || inBar === 4) bgBass(chord.bass, t);
        if (inBar === 0 || inBar === 4) bgKick(t);
        if (inBar % 2 === 1) bgHat(t);
    }

    function bgSchedule() {
        if (!bgOn || !ctx) return;
        while (bgNext < ctx.currentTime + BG_LOOKAHEAD) {
            bgPlayStep(bgStep, bgNext);
            bgNext += BG_STEP;
            bgStep = (bgStep + 1) % 32;
        }
    }

    function startBg() {
        if (!bgOn || bgTimer) return;
        if (!initAudio()) return;
        bgNext = ctx.currentTime + 0.1;
        bgStep = 0;
        bgTimer = setInterval(bgSchedule, 100);
    }

    function stopBg() {
        if (bgTimer) { clearInterval(bgTimer); bgTimer = null; }
    }

    function toggleBg() {
        bgOn = !bgOn;
        if (bgOn) startBg(); else stopBg();
        if (typeof logMessage === "function") {
            logMessage("Hintergrundmusik: " + (bgOn ? "AN" : "AUS"));
        }
    }

    // Browser erlauben Ton erst nach einem Klick/Tastendruck -> dann automatisch starten
    function firstGesture() {
        startBg();
        if (bgTimer) {
            document.removeEventListener("pointerdown", firstGesture, true);
            document.removeEventListener("keydown", firstGesture, true);
        }
    }
    document.addEventListener("pointerdown", firstGesture, true);
    document.addEventListener("keydown", firstGesture, true);

    // Schalter: Element auswählen = Musik an/aus
    elements.musik_schalter = {
        name: "Synth-Musik an/aus",
        color: "#ffffff",
        behavior: behaviors.WALL,
        category: "musik",
        state: "solid",
        density: 2000,
        desc: "Auswählen schaltet die eingebaute Synth-Hintergrundmusik an oder aus.",
        onSelect: toggleBg
    };

    // ---------- Eigener Musik-Player (Datei hochladen oder Link) ----------
    var audio = new Audio();
    audio.loop = true;
    audio.volume = 0.6;
    var objectUrl = null;
    var panelEl = null, statusEl = null, playBtn = null;

    function setStatus(text) {
        if (statusEl) statusEl.textContent = text;
    }

    function updatePlayBtn() {
        if (playBtn) playBtn.textContent = audio.paused ? "▶ Abspielen" : "⏸ Pause";
    }

    function loadSource(src, label) {
        // eingebaute Synth-Musik stoppen, damit sich nichts überlagert
        if (bgOn) { bgOn = false; stopBg(); }
        audio.src = src;
        setStatus("Lade: " + label);
        var p = audio.play();
        if (p && p.then) {
            p.then(function () {
                setStatus("Spielt: " + label);
                updatePlayBtn();
            }).catch(function () {
                setStatus("Konnte nicht abgespielt werden. Bitte auf ▶ klicken oder anderen Link/Datei probieren.");
                updatePlayBtn();
            });
        }
    }

    audio.addEventListener("error", function () {
        if (audio.src) setStatus("Fehler: Datei oder Link lässt sich nicht laden (nur direkte Audio-Links wie mp3/ogg/wav).");
        updatePlayBtn();
    });
    audio.addEventListener("play", updatePlayBtn);
    audio.addEventListener("pause", updatePlayBtn);

    function buildPlayer() {
        var box = document.createElement("div");
        box.style.cssText = "position:fixed;top:60px;right:8px;z-index:99999;font-family:sans-serif;font-size:13px;color:#fff;text-align:right;";

        var toggle = document.createElement("button");
        toggle.textContent = "🎵 Musik";
        toggle.style.cssText = "cursor:pointer;padding:6px 10px;border-radius:8px;border:1px solid #666;background:#222;color:#fff;font-size:14px;";
        box.appendChild(toggle);

        panelEl = document.createElement("div");
        panelEl.style.cssText = "display:none;margin-top:6px;background:rgba(20,20,20,0.95);padding:10px;border-radius:8px;width:250px;border:1px solid #555;text-align:left;";
        panelEl.innerHTML =
            '<div style="font-weight:bold;margin-bottom:6px;">Eigene Musik</div>' +
            '<button id="mp_file_btn" style="width:100%;cursor:pointer;padding:5px;margin-bottom:6px;">📁 Datei hochladen</button>' +
            '<input id="mp_file" type="file" accept="audio/*,.m4a,.mp3,.wav,.ogg,.oga,.opus,.flac,.aac,.weba,.mp4" style="display:none;">' +
            '<div style="display:flex;gap:4px;margin-bottom:6px;">' +
              '<input id="mp_url" type="text" placeholder="Link zu mp3/ogg/wav" style="flex:1;min-width:0;padding:4px;">' +
              '<button id="mp_url_btn" style="cursor:pointer;padding:4px 8px;">Laden</button>' +
            '</div>' +
            '<div style="display:flex;gap:4px;margin-bottom:6px;">' +
              '<button id="mp_play" style="flex:1;cursor:pointer;padding:5px;">▶ Abspielen</button>' +
              '<button id="mp_stop" style="cursor:pointer;padding:5px 8px;">⏹</button>' +
            '</div>' +
            '<label style="display:block;margin-bottom:4px;">Lautstärke ' +
              '<input id="mp_vol" type="range" min="0" max="100" value="60" style="width:100%;">' +
            '</label>' +
            '<label style="display:block;margin-bottom:6px;"><input id="mp_loop" type="checkbox" checked> Wiederholen</label>' +
            '<div id="mp_status" style="font-size:12px;color:#ccc;word-break:break-word;">Noch nichts geladen.</div>';
        box.appendChild(panelEl);

        // Eingaben dürfen keine Sandboxels-Tastenkürzel oder Malen auslösen
        ["keydown", "keyup", "keypress", "mousedown", "mouseup", "touchstart", "touchend", "pointerdown", "wheel"].forEach(function (ev) {
            box.addEventListener(ev, function (e) { e.stopPropagation(); });
        });

        document.body.appendChild(box);

        statusEl = panelEl.querySelector("#mp_status");
        playBtn = panelEl.querySelector("#mp_play");
        var fileInput = panelEl.querySelector("#mp_file");
        var urlInput = panelEl.querySelector("#mp_url");

        toggle.addEventListener("click", function () {
            panelEl.style.display = panelEl.style.display === "none" ? "block" : "none";
        });

        panelEl.querySelector("#mp_file_btn").addEventListener("click", function () { fileInput.click(); });

        fileInput.addEventListener("change", function () {
            var f = fileInput.files && fileInput.files[0];
            if (!f) return;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            // Manche Systeme melden für m4a & Co. keinen Dateityp -> anhand der Endung setzen
            var ext = (f.name.split(".").pop() || "").toLowerCase();
            var mimes = {
                m4a: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac",
                mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
                oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac",
                weba: "audio/webm"
            };
            var blob = (!f.type && mimes[ext]) ? new Blob([f], { type: mimes[ext] }) : f;
            objectUrl = URL.createObjectURL(blob);
            loadSource(objectUrl, f.name);
        });

        function loadUrl() {
            var u = urlInput.value.trim();
            if (!u) return;
            if (/youtu\.?be|spotify|soundcloud|deezer|apple\.com\/.*music/i.test(u)) {
                setStatus("Dieser Dienst geht leider nicht. Nimm einen direkten Link zu einer Audio-Datei (mp3, ogg, wav).");
                return;
            }
            var name = u.split("/").pop().split("?")[0] || u;
            loadSource(u, name);
        }
        panelEl.querySelector("#mp_url_btn").addEventListener("click", loadUrl);
        urlInput.addEventListener("keydown", function (e) { if (e.key === "Enter") loadUrl(); });

        playBtn.addEventListener("click", function () {
            if (!audio.src) { setStatus("Lade zuerst eine Datei oder einen Link."); return; }
            if (audio.paused) audio.play().catch(function () {}); else audio.pause();
        });
        panelEl.querySelector("#mp_stop").addEventListener("click", function () {
            audio.pause();
            audio.currentTime = 0;
            updatePlayBtn();
        });
        panelEl.querySelector("#mp_vol").addEventListener("input", function (e) {
            audio.volume = e.target.value / 100;
        });
        panelEl.querySelector("#mp_loop").addEventListener("change", function (e) {
            audio.loop = e.target.checked;
        });
    }

    if (document.body) buildPlayer();
    else document.addEventListener("DOMContentLoaded", buildPlayer);

    // Block zum Auf-/Zuklappen des Players
    elements.musik_player = {
        name: "Musik-Player",
        color: "#4dc3ff",
        behavior: behaviors.WALL,
        category: "musik",
        state: "solid",
        density: 2000,
        desc: "Auswählen öffnet oder schließt den Player zum Hochladen einer Musikdatei oder Eingeben eines Links.",
        onSelect: function () {
            if (panelEl) panelEl.style.display = panelEl.style.display === "none" ? "block" : "none";
        }
    };

    if (typeof logMessage === "function") {
        logMessage("Musik-Mod geladen! Oben rechts auf '🎵 Musik' klicken, um eigene Musik hochzuladen oder einen Link einzugeben.");
    }
})();
