import { auth, db } from "./firebase.js";
import {
  onAuthStateChanged, signInAnonymously
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  onValue, ref, runTransaction
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

const gameRef = ref(db, "burgerBunutanV2");
export const GROUPS = ["kids", "adults"];

const clean = value => typeof value === "string"
  ? value.normalize("NFKC").replace(/\s+/g, " ").trim()
  : "";

export const keyOf = name => clean(name).toLocaleLowerCase("en");

export const blankGame = () => ({
  schema: 1,
  roster: [],
  queue: [],
  picked: [],
  drawHistory: [],
  used: [],
  turn: null
});

export function normalizeGame(value) {
  const source = value && typeof value === "object" ? value : {};
  const list = items => Array.isArray(items)
    ? items.filter(item => typeof item === "string")
    : [];

  const queue = list(source.queue);
  const picked = list(source.picked);
  const roster = new Map();

  for (const item of Array.isArray(source.roster) ? source.roster : []) {
    const name = clean(item?.name);
    const group = GROUPS.includes(item?.group) ? item.group : "";
    if (name) roster.set(keyOf(name), { name, group });
  }

  // Existing names stay in the roster while the admin assigns their categories.
  for (const value of [...queue, ...picked]) {
    const name = clean(value);
    const key = keyOf(name);
    if (name && !roster.has(key)) roster.set(key, { name, group: "" });
  }

  return {
    ...blankGame(),
    roster: [...roster.values()],
    queue,
    picked,

    drawHistory: Array.isArray(source.drawHistory)
      ? source.drawHistory.filter(record =>
          record &&
          typeof record.picker === "string" &&
          typeof record.selected === "string" &&
          typeof record.group === "string"
        )
      : [],

    used: list(source.used),

    turn:
      source.turn && typeof source.turn === "object"
        ? source.turn
        : null
  };
}

let lastObserved = null;
let serverOffset = 0;

export function watchGame(callback, onError) {
  return onValue(gameRef, snapshot => {
    lastObserved = snapshot.val();
    callback(normalizeGame(lastObserved));
  }, onError);
}

export function watchConnection(callback) {
  return onValue(ref(db, ".info/connected"), snapshot => callback(snapshot.val() === true));
}

export function watchServerOffset(callback) {
  return onValue(ref(db, ".info/serverTimeOffset"), snapshot => {
    serverOffset = Number(snapshot.val()) || 0;
    callback(serverOffset);
  });
}

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

let initialAuthPromise;
let anonymousSignInPromise;

function waitForInitialAuth() {
  if (!initialAuthPromise) {
    initialAuthPromise = new Promise((resolve, reject) => {
      const unsubscribe = onAuthStateChanged(
        auth,
        user => {
          unsubscribe();
          resolve(user);
        },
        reject
      );
    });
  }

  return initialAuthPromise;
}

export async function ensurePlayer() {
  // Wait for Firebase to restore any existing session.
  await waitForInitialAuth();

  if (auth.currentUser) {
    return auth.currentUser;
  }

  // Share one sign-in attempt if multiple actions start together.
  if (!anonymousSignInPromise) {
    anonymousSignInPromise = signInAnonymously(auth)
      .then(result => result.user)
      .finally(() => {
        anonymousSignInPromise = null;
      });
  }

  return anonymousSignInPromise;
}

function gameError(message, code = "game-error") {
  return Object.assign(new Error(message), { code });
}

async function changeGame(update) {
  await ensurePlayer();

  const initial = lastObserved;
  let firstCall = true;
  let failure;
  let output;

  const result = await runTransaction(gameRef, value => {
    // The first callback may receive null before Firebase has the server value.
    const current = firstCall && value === null && initial !== null ? initial : value;
    firstCall = false;
    const game = normalizeGame(current);
    const attempt = update(game, Date.now() + serverOffset);

    failure = attempt.error;
    output = attempt.output;
    return failure ? undefined : game;
  }, { applyLocally: false });

  if (!result.committed) {
    throw failure || gameError("The draw could not be updated. Please try again.");
  }

  lastObserved = result.snapshot.val();
  return output;
}

export async function drawName(name, group) {
  await ensurePlayer();

  const pickerKey = keyOf(name);

  if (!pickerKey) throw gameError("Pick your name from the list.");
  if (!GROUPS.includes(group)) throw gameError("Choose Kids or Adults.");

  const random = Math.random();
  const uid = auth.currentUser?.uid;
  const turnId = globalThis.crypto?.randomUUID?.()
    ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);

  return changeGame((game, now) => {
    const picker = game.roster.find(person => keyOf(person.name) === pickerKey);

    if (!picker) {
      return { error: gameError("Your name is not on the list. Message Justin Bulot.", "unknown-picker") };
    }

    if (game.used.includes(pickerKey)) {
      return { error: gameError("This user already picked", "already-picked") };
    }

    if (!picker.group) {
      return { error: gameError("Justin Bulot needs to assign your name to Kids or Adults.", "unassigned-picker") };
    }

    if (picker.group !== group) {
      const assigned = picker.group === "kids" ? "Kids" : "Adults";
      return { error: gameError(`Your assigned group is ${assigned}.`, "wrong-group") };
    }

    if (game.turn && Number(game.turn.nextAt) > now) {
      return { error: gameError("Please wait for the current turn to finish.", "turn-active") };
    }

    // Get everyone assigned to the selected category.
    const groupMembers = game.roster.filter(
      person => person.group === group
    );

    const groupNames = new Set(
      groupMembers.map(person => keyOf(person.name))
    );

    // Get the names in this category that have not been drawn.
    const groupPool = game.queue
      .map((candidate, index) => ({
        candidate,
        index,
        key: keyOf(candidate)
      }))
      .filter(candidate => groupNames.has(candidate.key));

    if (!groupPool.length) {
      return {
        error: gameError(
          "There are no names left to draw in this group.",
          "empty-group"
        )
      };
    }

    // Duplicate recipient names make it impossible to distinguish
    // participants reliably, so ask the admin to check them.
    const uniqueNames = new Set(
      groupPool.map(candidate => candidate.key)
    );

    if (uniqueNames.size !== groupPool.length) {
      return {
        error: gameError(
          "This group has duplicate recipient names. Please ask the admin to check the list.",
          "duplicate-recipient"
        )
      };
    }

    // Find the people in this category who still need a turn,
    // excluding the person who is drawing right now.
    const futurePickers = groupMembers
      .map(person => keyOf(person.name))
      .filter(key =>
        key !== pickerKey &&
        !game.used.includes(key)
      );

    const eligible = groupPool.filter(candidate => {
      // A person cannot pick their own name.
      if (candidate.key === pickerKey) {
        return false;
      }

      // Check which names would remain after this candidate is picked.
      const remainingNames = groupPool.filter(
        other => other.index !== candidate.index
      );

      if (remainingNames.length < futurePickers.length) {
        return false;
      }

      // If only one person will be left to draw, make sure
      // at least one remaining name is not their own.
      if (futurePickers.length === 1) {
        return remainingNames.some(
          other => other.key !== futurePickers[0]
        );
      }

      return true;
    });

    if (!eligible.length) {
      return {
        error: gameError(
          "No valid draw is available for this group. Please contact Justin Bulot.",
          "no-valid-draw"
        )
      };
    }

    const { index } =
      eligible[Math.floor(random * eligible.length)];
    const [selected] = game.queue.splice(index, 1);
    const revealAt = now + 2000;

    game.used.push(pickerKey);
    game.picked.push(selected);

    // Record who picked whom in the same Firebase transaction.
    game.drawHistory.push({
      picker: picker.name,
      selected,
      group
    });

    game.turn = {
      id: turnId,
      uid,
      group,
      name: selected,
      revealAt,
      nextAt: revealAt + 5000
    };

    return { output: { turnId } };
  });
}

export async function addNames(values, group) {
  if (!GROUPS.includes(group)) throw gameError("Choose Kids or Adults for these names.");

  const names = Array.isArray(values) ? values.map(clean).filter(Boolean) : [];

  if (!names.length || names.length > 500 || names.some(name => name.length > 90)) {
    throw gameError("Enter up to 500 names, each 1 to 90 characters.");
  }

  return changeGame((game, now) => {
    if (game.turn && Number(game.turn.nextAt) > now) {
      return { error: gameError("Wait until the current turn ends.", "turn-active") };
    }

    const roster = new Map(game.roster.map(person => [keyOf(person.name), person]));
    const output = { added: 0, reassigned: 0, skipped: 0 };

    for (const name of names) {
      const key = keyOf(name);
      const person = roster.get(key);

      if (!person) {
        roster.set(key, { name, group });
        game.queue.push(name);
        output.added++;
      } else if (person.group !== group) {
        person.group = group;
        output.reassigned++;
      } else {
        output.skipped++;
      }
    }

    game.roster = [...roster.values()];
    return { output };
  });
}

export async function removeName(name) {
  const targetKey = keyOf(name);

  if (!targetKey) {
    throw gameError("Invalid name.", "invalid-name");
  }

  return changeGame(game => {
    const matches = game.queue.filter(
      item => keyOf(item) === targetKey
    );

    if (!matches.length) {
      return {
        error: gameError(
          "This name is no longer in Remaining. Please refresh and try again.",
          "not-remaining"
        )
      };
    }

    // Stop if the database contains conflicting duplicate records.
    if (
      matches.length !== 1 ||
      game.picked.some(item => keyOf(item) === targetKey)
    ) {
      return {
        error: gameError(
          "This name has conflicting records. Check the draw list before removing it.",
          "conflicting-records"
        )
      };
    }

    // Remove the name from the remaining draw list.
    game.queue = game.queue.filter(
      item => keyOf(item) !== targetKey
    );

    // Remove the person from the picker dropdown.
    game.roster = game.roster.filter(
      person => keyOf(person.name) !== targetKey
    );

    // Previous picks and draw history remain recorded.
    return {
      output: {
        removed: matches[0],
        alreadyPicked: game.used.includes(targetKey)
      }
    };
  });
}

export async function resetGame() {
  return changeGame((game, now) => {
    if (game.turn && Number(game.turn.nextAt) > now) {
      return { error: gameError("Wait until the current turn ends.", "turn-active") };
    }

    Object.assign(game, blankGame());
    return { output: { reset: true } };
  });
}