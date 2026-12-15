import { createSprites, palette, suspense, celebrations } from "./pixel-art.js";
import { auth } from "./firebase.js";
import {
  blankGame,
  watchGame,
  watchConnection,
  watchServerOffset,
  watchAuth,
  ensurePlayer,
  drawName,
  addNames,
  resetGame,
  keyOf,
  removeName
} from "./storage.js";

export function initBunutan() {
  const $ = id => document.getElementById(id);
  const DRAW_MS = 2000;
  const COOLDOWN_MS = 5000;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finaleGif = new URL("../assets/finale.gif", import.meta.url).href;
  const sprites = createSprites();

  for (const id of ["logo", "mascot", "hello"]) $(id).src = sprites.burger;

  const clean = name => name.normalize("NFKC").replace(/\s+/g, " ").trim();
  const groupLabel = group => ({ kids: "Kids", adults: "Adults" })[group] || "Unassigned";

  let game = blankGame();
  let connected = false;
  let loaded = false;
  let offset = 0;
  let soundOn = true;
  let busy = false;
  let localError = "";
  let dismissed = "";
  let shownTurn = "";
  let stopGame;
  let unlocked = false;
  let timerId;
  let shown = "";
  let reactionIndex = -1;
  let initiatedHere = false;
  let audio;
  let master;
  let selection = null;
  // Music.mp3 is in the project root, one folder above src.
const backgroundMusic = new Audio(
  new URL("../Music.mp3", import.meta.url).href
);

backgroundMusic.loop = true;
backgroundMusic.volume = 0.2;

function startBackgroundMusic() {
  if (soundOn && backgroundMusic.paused) {
    backgroundMusic.play().catch(error => {
      console.warn("Could not play Music.mp3:", error);
    });
  }
}

// Browsers allow audio after the user interacts with the page.
document.addEventListener("click", startBackgroundMusic);

  function chime(pitches, gap = .09) {
    if (!soundOn) return;

    try {
      if (!audio) {
        audio = new (window.AudioContext || window.webkitAudioContext)();
        master = audio.createGain();
        master.connect(audio.destination);
      }

      master.gain.value = 1;
      if (audio.state === "suspended") audio.resume().catch(() => {});

      pitches.forEach((pitch, index) => {
        const start = audio.currentTime + .012 + index * gap;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();

        oscillator.type = index % 2 ? "triangle" : "square";
        oscillator.frequency.value = pitch;
        gain.gain.setValueAtTime(.001, start);
        gain.gain.exponentialRampToValueAtTime(.038, start + .02);
        gain.gain.exponentialRampToValueAtTime(.001, start + .18);
        oscillator.connect(gain).connect(master);
        oscillator.start(start);
        oscillator.stop(start + .19);
      });
    } catch {
      // Drawing still works if audio is unavailable.
    }
  }

  function findPicker(key) {
    return game.roster.find(person => keyOf(person.name) === key);
  }

  function pickerIssue(person, group) {
    if (!person) return "Pick your name from the list.";
    if (game.used.includes(keyOf(person.name))) return "This user already picked";
    if (!person.group) return "Message Justin Bulot to assign your category.";

    if (person.group !== group) {
      return "Your assigned category is " + groupLabel(person.group) + ".";
    }

    const namesInGroup = new Set(
      game.roster.filter(member => member.group === group).map(member => keyOf(member.name))
    );

    if (!game.queue.some(name => namesInGroup.has(keyOf(name)))) {
      return "There are no names left to draw in " + groupLabel(group) + ".";
    }

    return "";
  }

  function validate() {
    const person = selection ? findPicker(selection.key) : null;
    const issue = selection ? pickerIssue(person, selection.group) : "";
    const active = game.turn && Date.now() + offset < Number(game.turn.nextAt);
    const ready = connected && loaded;
    const available = ready && !!selection && !issue && !active && !busy;

    $("choosePicker").disabled = !ready || busy;
    $("burger").disabled = $("flip").disabled = !available;
    $("flipGuide").hidden = !available;
    $("pickerSummary").hidden = !person;
    $("pickerSummary").textContent = person ? person.name + " · " + groupLabel(selection.group) : "";

    $("entryMessage").textContent = localError || (!ready
      ? "Connecting to Firebase…"
      : issue || (!game.roster.length ? "Ask the admin to add names first." : ""));

    if (!active && !$("entry").hidden) {
      $("cue").textContent = available
        ? "Ikaw na! I-flip ang burger."
        : "Piliin ang pangalan at category mo.";
    }

    return available;
  }

  function syncPickerOptions() {
    const select = $("pickerName");
    const previous = select.value;
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose your name";

    const sorted = [...game.roster].sort((a, b) => a.name.localeCompare(b.name));
    const options = sorted.map(person => {
      const option = document.createElement("option");
      option.value = keyOf(person.name);
      option.textContent = person.name;
      return option;
    });

    select.replaceChildren(placeholder, ...options);
    select.value = findPicker(previous) ? previous : "";
  }

  function setPickerError(message = "") {
    $("pickerError").textContent = message;
    $("pickerError").hidden = !message;
  }

  function showPickerStep(step) {
    const steps = {
      name: ["pickerNameStep", "Who are you?", "pickerName"],
      category: ["pickerCategoryStep", "Are you a kid or an adult?", "pickerKids"],
      message: ["pickerMessageStep", "Already picked", "pickerMessageOk"]
    };

    for (const [name, [id]] of Object.entries(steps)) $(id).hidden = name !== step;

    const [, question, focus] = steps[step];
    $("pickerQuestion").textContent = question;
    setPickerError();

    if (!$("pickerDialog").open) $("pickerDialog").showModal();
    $(focus).focus();
  }

  function alreadyPicked() {
    selection = null;
    localError = "";
    $("pickerMessage").textContent = "This user already picked";
    showPickerStep("message");
    validate();
  }

  function openPicker() {
    if ($("choosePicker").disabled) return;

    selection = null;
    localError = "";
    syncPickerOptions();
    $("pickerName").value = "";
    showPickerStep("name");
    validate();
  }

  function confirmGroup(group) {
    const person = findPicker($("pickerName").value);

    if (person && game.used.includes(keyOf(person.name))) {
      alreadyPicked();
      return;
    }

    const issue = pickerIssue(person, group);

    if (issue) {
      setPickerError(issue);
      return;
    }

    selection = { key: keyOf(person.name), group };
    $("pickerDialog").close();

    if (validate()) $("flip").focus();
  }

  $("choosePicker").onclick = openPicker;
  $("pickerClose").onclick = () => $("pickerDialog").close();
  $("pickerBack").onclick = $("pickerMessageOk").onclick = () => showPickerStep("name");
  $("pickerName").onchange = () => setPickerError();

  $("pickerContinue").onclick = () => {
    const person = findPicker($("pickerName").value);

    if (!person) {
      setPickerError("Pick your name from the list.");
    } else if (game.used.includes(keyOf(person.name))) {
      alreadyPicked();
    } else {
      showPickerStep("category");
    }
  };

  $("pickerKids").onclick = () => confirmGroup("kids");
  $("pickerAdults").onclick = () => confirmGroup("adults");

  function showMemes(pair) {
    for (const [index, side] of ["left", "right"].entries()) {
      $(side + "Meme").src = sprites[pair[index][0]];
      $(side + "Caption").textContent = pair[index][1];
    }
  }

  function burst() {
    if (reducedMotion.matches) return;

    $("confetti").replaceChildren(...Array.from({ length: 24 }, (_, index) => {
      const piece = document.createElement("i");
      const angle = index * Math.PI / 12;
      const radius = 85 + index % 4 * 33;
      piece.style.setProperty("--x", Math.cos(angle) * radius + "px");
      piece.style.setProperty("--y", Math.sin(angle) * radius + "px");
      piece.style.setProperty("--color", palette[1 + index % 4]);
      return piece;
    }));
  }

  function tick() {
    clearTimeout(timerId);

    const now = Date.now() + offset;
    const latest = game.turn;
    const mixing = !!latest && now < Number(latest.revealAt);
    const globalWait = !!latest && now < Number(latest.nextAt);
    const mine = !!latest && latest.uid === auth.currentUser?.uid && latest.id !== dismissed;
    const turn = mine ? latest : null;
    const finale = !!turn && !mixing && !game.queue.length;
    const cooldown = turn && !mixing ? Math.max(0, turn.nextAt - now) : 0;
    const waiting = !turn && globalWait;
    const mode = waiting ? "waiting" : !turn ? "entry" : mixing ? "mixing" : finale ? "finale" : "result";

    if ((latest?.id || "") !== shownTurn) {
      shown = "";
      shownTurn = latest?.id || "";
      reactionIndex = -1;
      $("sceneTitle").classList.remove("pop");
    }

    const changed = mode !== shown;
    $("entry").hidden = !!turn || waiting;
    $("scene").hidden = !turn && !waiting;
    $("admin").disabled = busy;
    $("arcade").classList.toggle("mixing", mixing);
    $("remaining").textContent = game.queue.length + Number(mixing);
    $("picked").textContent = game.picked.length - Number(mixing);

    $("stageLabel").textContent = mixing ? "Picking a name…"
      : waiting ? "May bumubunot…"
      : finale ? "Last name drawn!"
      : turn ? "Name picked!" : "Ready to draw?";

    $("progress").hidden = !mixing && !cooldown && !waiting;
    $("timer").hidden = !cooldown && !waiting;
    $("next").hidden = !turn || mixing;
    $("next").textContent = finale ? "Back to names" : "Next picker →";
    $("next").disabled = !!cooldown;
    $("finale").hidden = !finale;
    $("reactions").hidden = finale || waiting;
    $("sound").textContent = soundOn ? "♪ Sound on" : "♪ Sound off";
    $("sound").setAttribute("aria-pressed", String(soundOn));

    validate();

    if (waiting) {
      const left = Math.max(0, latest.nextAt - now);
      $("sceneLabel").textContent = "May turn pa";
      $("sceneTitle").textContent = "Wait lang!";
      $("sceneCopy").textContent = "May bumubunot sa ibang device.";
      $("cue").textContent = "Hintayin ang next turn.";
      $("timer").textContent = "Next picker in " + Math.ceil(left / 1000) + "s";
      $("progress").value = 1 - Math.min(1, left / (DRAW_MS + COOLDOWN_MS));
      $("progress").setAttribute("aria-label", "Time until next picker");
      timerId = setTimeout(tick, Math.min(125, left));
    } else if (mixing) {
      if (changed) {
        $("sceneLabel").textContent = "Bumubunot…";
        $("sceneTitle").textContent = "Wait lang!";
        $("sceneCopy").textContent = "Umiikot na ang burger.";
        $("cue").textContent = "Sandali, may bunot na…";
      }

      const elapsed = Math.max(0, DRAW_MS - Math.max(0, turn.revealAt - now));
      const index = Math.min(3, Math.floor(elapsed / 500));

      if (index !== reactionIndex) {
        showMemes(suspense[index]);
        if (initiatedHere) chime([[330, 392], [392, 494], [494, 587], [587, 698]][index]);
        reactionIndex = index;
      }

      $("progress").value = elapsed / DRAW_MS;
      $("progress").setAttribute("aria-label", "Drawing progress");
      timerId = setTimeout(tick, Math.min(125, turn.revealAt - now));
    } else if (turn) {
      if (changed) {
        $("sceneLabel").textContent = finale ? "Huling bunot!" : "Ang nabunot mo";
        $("sceneTitle").textContent = turn.name;
        $("sceneTitle").classList.add("pop");
        $("sceneCopy").textContent = finale ? "Tapos na! Nag-victory dance na ang burger." : "Ayan na, kapamilya!";
        $("cue").textContent = finale ? "Ubos na ang pangalan. Salamat sa paglalaro!" : "Ready na ang bunot!";

        if (finale) {
          $("finale").src = reducedMotion.matches ? sprites.burger : finaleGif;
          $("finale").alt = reducedMotion.matches ? "Smiling pixel burger" : "Pixel burger dancing under confetti";
        } else {
          showMemes(celebrations[(game.picked.length - 1) % celebrations.length]);
        }

        burst();

        if (initiatedHere) {
          chime(finale ? [523, 659, 784, 1047, 784, 1047, 1319] : [523, 659, 784, 1047]);
          $("sceneTitle").focus();
        }

        initiatedHere = false;
      }

      if (cooldown) {
        $("timer").textContent = "Next picker in " + Math.ceil(cooldown / 1000) + "s";
        $("progress").value = 1 - cooldown / COOLDOWN_MS;
        $("progress").setAttribute("aria-label", "Time until next picker");
        timerId = setTimeout(tick, Math.min(125, cooldown));
      }
    }

    shown = mode;
  }

  async function draw(event) {
    event.preventDefault();
    localError = "";

    if (!selection || busy) return;

    if (game.used.includes(selection.key)) {
      alreadyPicked();
      return;
    }

    if (!validate()) return;

    const person = findPicker(selection.key);
    const group = selection.group;
    busy = true;
    initiatedHere = true;
    reactionIndex = -1;
    validate();

    try {
      await drawName(person.name, group);
    } catch (error) {
      initiatedHere = false;
      if (error.code === "already-picked") alreadyPicked();
      else localError = error.message || "Unable to draw. Please try again.";
    } finally {
      busy = false;
      tick();
    }
  }

  $("entry").onsubmit = draw;

  $("next").onclick = () => {
    const turn = game.turn;
    if (!turn || Date.now() + offset < turn.nextAt) return;

    dismissed = turn.id;
    selection = null;
    localError = "";
    tick();
    $("choosePicker").focus();
  };

$("sound").onclick = () => {
  soundOn = !soundOn;

  if (soundOn) {
    chime([523, 659, 784]);
    startBackgroundMusic();
  } else {
    backgroundMusic.pause();

    if (master) {
      master.gain.value = 0;
    }
  }

  tick();
};

async function handleRemove(name, button) {
  if (!unlocked || busy) return;

  const alreadyPicked = game.used.includes(keyOf(name));

  const warning = alreadyPicked
    ? "\n\nThis person has already picked someone. Removing them may leave another person without a valid name to draw."
    : "";

  const confirmed = window.confirm(
    'Remove "' + name + '" from the participant list?\n\n' +
    "Past draw history will be kept." +
    warning
  );

  if (!confirmed) return;

  busy = true;
  button.disabled = true;

  $("adminMessage").textContent = "Removing " + name + "…";

  try {
    const result = await removeName(name);

    $("adminMessage").textContent = result.alreadyPicked
      ? name +
        " was removed. Because they already drew, another person may have no valid name left."
      : name + " was removed.";
  } catch (error) {
    $("adminMessage").textContent =
      error.message || "Could not remove the name.";
  } finally {
    busy = false;
    renderLists();
    tick();
  }
}

function renderLists() {
  // Remaining names with individual Remove buttons.
  const remainingItems = game.queue.map(name => {
    const item = document.createElement("li");
    const label = document.createElement("span");
    const button = document.createElement("button");

    const person = findPicker(keyOf(name));

    label.textContent = person
      ? name + " · " + groupLabel(person.group)
      : name;

    button.type = "button";
    button.className = "remove-name";
    button.textContent = "Remove";
    button.setAttribute("aria-label", "Remove " + name);

    button.onclick = () => handleRemove(name, button);

    item.append(label, button);

    return item;
  });

  if (!remainingItems.length) {
    const item = document.createElement("li");
    item.textContent = "—";
    remainingItems.push(item);
  }

  $("waitingList").replaceChildren(...remainingItems);

  // Existing Drawn list.
  const drawnItems = (
    game.picked.length ? game.picked : ["—"]
  ).map(name => {
    const item = document.createElement("li");
    const person = findPicker(keyOf(name));

    item.textContent = person
      ? name + " · " + groupLabel(person.group)
      : name;

    return item;
  });

  $("drawnList").replaceChildren(...drawnItems);

  // Existing Who picked whom list.
  const historyItems = game.drawHistory.map(record => {
    const item = document.createElement("li");

    item.textContent =
      record.picker +
      " → " +
      record.selected +
      " (" +
      groupLabel(record.group) +
      ")";

    return item;
  });

  if (!historyItems.length) {
    const empty = document.createElement("li");
    empty.textContent = "No recorded draws yet.";
    historyItems.push(empty);
  }

  $("drawHistoryList").replaceChildren(...historyItems);
}

  $("admin").onclick = () => {
    renderLists();
    $("manager").showModal();
  };

  $("closeAdmin").onclick = () => $("manager").close();

  $("manager").onclose = () => {
    $("resetConfirm").hidden = true;
    $("pin").value = "";
    $("loginMessage").textContent = "";
  };

  $("login").onsubmit = event => {
    event.preventDefault();

    if ($("pin").value !== "burgeradmin") {
      $("loginMessage").textContent = "Wrong password. Try again.";
      return;
    }

    unlocked = true;
    $("pin").value = "";
    $("loginMessage").textContent = "";
    $("login").hidden = true;
    $("manage").hidden = false;
    $("roster").focus();
  };

  $("add").onsubmit = async event => {
    event.preventDefault();
    if (!unlocked || busy) return;

    const names = $("roster").value.split(/\r?\n/).map(clean).filter(Boolean);
    if (!names.length || names.length > 500 || names.some(name => name.length > 90)) {
      $("adminMessage").textContent = "Enter up to 500 names, each 1 to 90 characters.";
      return;
    }

    busy = true;
    $("adminMessage").textContent = "Adding names…";

    try {
      const result = await addNames(names, $("rosterGroup").value);
      $("adminMessage").textContent =
        result.added + " added, " + result.reassigned + " assigned or moved, " +
        result.skipped + " already in this category.";
      $("roster").value = "";
    } catch (error) {
      $("adminMessage").textContent = error.message || "Could not add names.";
    } finally {
      busy = false;
      tick();
    }
  };

  $("resetAsk").onclick = () => { $("resetConfirm").hidden = false; };
  $("resetNo").onclick = () => { $("resetConfirm").hidden = true; };

  $("resetYes").onclick = async () => {
    if (!unlocked || busy) return;

    busy = true;
    $("adminMessage").textContent = "Resetting…";

    try {
      await resetGame();
      dismissed = "";
      selection = null;
      $("resetConfirm").hidden = true;
      $("adminMessage").textContent = "Bunutan reset.";
    } catch (error) {
      $("adminMessage").textContent = error.message || "Could not reset.";
    } finally {
      busy = false;
      tick();
    }
  };

  $("help").onclick = () => $("intro").showModal();
  $("intro").onclose = () => {
    if (game.roster.length && !$("entry").hidden) openPicker();
    else if (!$("choosePicker").disabled) $("choosePicker").focus();
  };

  watchConnection(value => {
    connected = value;
    tick();
  });

  watchServerOffset(value => {
    offset = value;
    tick();
  });

  watchAuth(async user => {
    if (stopGame) {
      stopGame();
      stopGame = null;
    }

    loaded = false;

    if (!user) {
      try {
        await ensurePlayer();
      } catch {
        localError = "Firebase sign-in failed. Check Authentication settings.";
        tick();
      }
      return;
    }

    stopGame = watchGame(value => {
      game = value;
      loaded = true;
      localError = "";
      syncPickerOptions();
      renderLists();
      tick();

      if (
        !busy && selection && game.used.includes(selection.key) &&
        !$("manager").open && !$("intro").open &&
        game.turn?.uid !== auth.currentUser?.uid
      ) alreadyPicked();
    }, () => {
      localError = "Cannot read Firebase. Check your database rules.";
      loaded = false;
      tick();
    });
  });

  tick();
  $("intro").showModal();
}