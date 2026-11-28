import { getCardById } from '../data/cardRegistry';
import { getSavedAuthToken } from './authService';

export interface CommunityDeck {
  id: number;
  name: string;
  description: string;
  authorName: string;
  userId: number | null;
  coverCardId: string | null;
  cardIds: string[];
  importsCount: number;
  createdAt: string;
}

export interface DeckOwnershipSummary {
  totalCards: number;
  ownedCopies: number;
  missingCopies: number;
  missingByCardId: Record<string, number>;
}

export function pickCoverCardId(cardIds: string[]): string | null {
  for (const id of cardIds) {
    const card = getCardById(id);
    if (card && (card.type === 'EVOLUTION' || card.type === 'STAND')) return id;
  }
  for (const id of cardIds) {
    const card = getCardById(id);
    if (card && card.type === 'CHARACTER') return id;
  }
  return cardIds[0] ?? null;
}

export function getDeckOwnershipSummary(
  cardIds: string[],
  ownedCards: Record<string, number>,
): DeckOwnershipSummary {
  const needed: Record<string, number> = {};
  for (const id of cardIds) {
    needed[id] = (needed[id] ?? 0) + 1;
  }

  let ownedCopies = 0;
  let missingCopies = 0;
  const missingByCardId: Record<string, number> = {};

  for (const [id, count] of Object.entries(needed)) {
    const card = getCardById(id);
    if (!card || card.type === 'ENERGY') {
      ownedCopies += count;
      continue;
    }
    const have = Math.max(0, ownedCards[id] ?? 0);
    const matched = Math.min(count, have);
    ownedCopies += matched;
    const missing = count - matched;
    if (missing > 0) {
      missingCopies += missing;
      missingByCardId[id] = missing;
    }
  }

  return {
    totalCards: cardIds.length,
    ownedCopies,
    missingCopies,
    missingByCardId,
  };
}

function authHeaders(): Record<string, string> {
  const token = getSavedAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchCommunityDecks(
  sort: 'recent' | 'popular' = 'recent',
  query = '',
): Promise<{ ok: boolean; decks: CommunityDeck[]; error?: string }> {
  try {
    const params = new URLSearchParams({ sort });
    if (query.trim()) params.set('q', query.trim());
    const res = await fetch(`/api/community-decks?${params.toString()}`);
    const data = (await res.json().catch(() => ({}))) as {
      decks?: CommunityDeck[];
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, decks: [], error: data.error || 'No se pudieron cargar los mazos.' };
    }
    return { ok: true, decks: Array.isArray(data.decks) ? data.decks : [] };
  } catch {
    return { ok: false, decks: [], error: 'Error de conexión con el servidor.' };
  }
}

export async function publishCommunityDeck(payload: {
  name: string;
  description?: string;
  authorName?: string;
  coverCardId?: string | null;
  cardIds: string[];
}): Promise<{ ok: boolean; deck?: CommunityDeck; error?: string }> {
  try {
    const res = await fetch('/api/community-decks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({
        ...payload,
        coverCardId: payload.coverCardId ?? pickCoverCardId(payload.cardIds),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      deck?: CommunityDeck;
      error?: string;
    };
    if (!res.ok || !data.deck) {
      return { ok: false, error: data.error || 'No se pudo publicar el mazo.' };
    }
    return { ok: true, deck: data.deck };
  } catch {
    return { ok: false, error: 'Error de conexión al publicar el mazo.' };
  }
}

export async function recordCommunityDeckImport(deckId: number): Promise<number | null> {
  try {
    const res = await fetch(`/api/community-decks/${deckId}/import`, {
      method: 'POST',
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { importsCount?: number };
    return typeof data.importsCount === 'number' ? data.importsCount : null;
  } catch {
    return null;
  }
}

export async function deleteCommunityDeck(
  deckId: number,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/community-decks/${deckId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'No se pudo eliminar el mazo.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Error de conexión al eliminar el mazo.' };
  }
}
