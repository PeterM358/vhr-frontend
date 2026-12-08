/**
 * Persist mid-flight Request Service wizard so Choose-on-map (and similar
 * detours) can return without wiping vehicle/problem/visit progress.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../constants/storageKeys';

const MAX_AGE_MS = 6 * 60 * 60 * 1000;

function emptyWizardMeta() {
  return { currentStepId: null, completedStepIds: [] };
}

export async function saveRepairRequestDraft(partial = {}) {
  const key = STORAGE_KEYS.REPAIR_REQUEST_DRAFT;
  let existing = {};
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) existing = JSON.parse(raw) || {};
  } catch {
    existing = {};
  }
  const next = {
    ...existing,
    ...partial,
    form: { ...(existing.form || {}), ...(partial.form || {}) },
    completedStepIds: Array.isArray(partial.completedStepIds)
      ? partial.completedStepIds
      : existing.completedStepIds || [],
    currentStepId:
      partial.currentStepId !== undefined
        ? partial.currentStepId
        : existing.currentStepId || null,
    updatedAt: Date.now(),
  };
  try {
    await AsyncStorage.setItem(key, JSON.stringify(next));
  } catch {
    // best-effort
  }
  return next;
}

export async function loadRepairRequestDraft() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.REPAIR_REQUEST_DRAFT);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const updatedAt = Number(parsed.updatedAt) || 0;
    if (updatedAt && Date.now() - updatedAt > MAX_AGE_MS) {
      await clearRepairRequestDraft();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearRepairRequestDraft() {
  try {
    await AsyncStorage.removeItem(STORAGE_KEYS.REPAIR_REQUEST_DRAFT);
  } catch {
    // ignore
  }
}

/** Wizard adapter that shares the same draft key (step dots + landing step). */
export function createRepairRequestDraftAdapter() {
  const key = STORAGE_KEYS.REPAIR_REQUEST_DRAFT;

  return {
    async loadState() {
      const draft = await loadRepairRequestDraft();
      if (!draft) {
        return { values: {}, ...emptyWizardMeta() };
      }
      return {
        values: { ...(draft.values || {}) },
        currentStepId: draft.currentStepId || null,
        completedStepIds: Array.isArray(draft.completedStepIds) ? draft.completedStepIds : [],
      };
    },
    async saveStep(stepId, payload) {
      const draft = (await loadRepairRequestDraft()) || {};
      const completed = Array.from(
        new Set([...(draft.completedStepIds || []), stepId].filter(Boolean)),
      );
      const next = {
        ...draft,
        values: { ...(payload || {}) },
        currentStepId: stepId,
        completedStepIds: completed,
        updatedAt: Date.now(),
      };
      try {
        await AsyncStorage.setItem(key, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    },
    async getProgress() {
      return null;
    },
    async clear() {
      await clearRepairRequestDraft();
    },
  };
}
