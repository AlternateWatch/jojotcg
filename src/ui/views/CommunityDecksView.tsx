import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Flame,
  Globe,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import { getCardById } from '../../data/cardRegistry';
import { DEFAULT_RULES_CONFIG } from '../../data/rulesConfig';
import {
  deleteCommunityDeck,
  fetchCommunityDecks,
  getDeckOwnershipSummary,
  pickCoverCardId,
  publishCommunityDeck,
  recordCommunityDeckImport,
  type CommunityDeck,
} from '../../services/communityDecksService';
import { useAppStore } from '../../store/useAppStore';
import { CardView } from '../components/cards/CardView';

const TYPE_LABELS: Record<string, string> = {
  CHARACTER: 'Personajes',
  STAND: 'Stands',
  EVOLUTION: 'Evoluciones',
  ITEM: 'Objetos',
  LOCATION: 'Lugares',
  ENERGY: 'Energías',
};

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

export function CommunityDecksView() {
  const authUser = useAppStore((s) => s.authUser);
  const progression = useAppStore((s) => s.progression);
  const customDecks = useAppStore((s) => s.customDecks);
  const allDecks = useAppStore((s) => s.allDecks);
  const saveDeck = useAppStore((s) => s.saveDeck);
  const openInspector = useAppStore((s) => s.openInspector);
  const setScreen = useAppStore((s) => s.setScreen);
  const setSelectedDeckId = useAppStore((s) => s.setSelectedDeckId);

  const [decks, setDecks] = useState<CommunityDeck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<'recent' | 'popular'>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDeckId, setExpandedDeckId] = useState<number | null>(null);
  const [importedDeckIds, setImportedDeckIds] = useState<Record<number, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Publish form state
  const [showPublishPanel, setShowPublishPanel] = useState(false);
  const initialSourceDeck = customDecks[0] ?? allDecks[0];
  const [selectedSourceDeckId, setSelectedSourceDeckId] = useState<string>(
    initialSourceDeck?.id ?? '',
  );
  const [publishName, setPublishName] = useState<string>(initialSourceDeck?.name ?? '');
  const [publishCoverCardId, setPublishCoverCardId] = useState<string>(
    initialSourceDeck?.coverCardId ??
      (initialSourceDeck ? (pickCoverCardId(initialSourceDeck.cardIds) ?? '') : ''),
  );
  const [publishDescription, setPublishDescription] = useState('');
  const [publishAuthor, setPublishAuthor] = useState(authUser?.username ?? '');
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const loadDecks = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchCommunityDecks(sort);
    if (res.ok) {
      setDecks(res.decks);
    } else {
      setError(res.error ?? 'No se pudieron cargar los mazos de la comunidad.');
    }
    setLoading(false);
  }, [sort]);

  useEffect(() => {
    void loadDecks();
  }, [loadDecks]);

  useEffect(() => {
    if (authUser?.username) {
      setPublishAuthor(authUser.username);
    }
  }, [authUser?.username]);

  const selectedSourceDeck = useMemo(
    () => allDecks.find((d) => d.id === selectedSourceDeckId),
    [allDecks, selectedSourceDeckId],
  );
  const publishUniqueCards = useMemo(() => {
    if (!selectedSourceDeck) return [];
    const seen = new Set<string>();
    const list: { id: string; name: string }[] = [];
    for (const cid of selectedSourceDeck.cardIds) {
      if (seen.has(cid)) continue;
      seen.add(cid);
      const c = getCardById(cid);
      if (c) list.push({ id: c.id, name: c.name });
    }
    return list;
  }, [selectedSourceDeck]);

  const handleSelectSourceDeck = (deckId: string) => {
    setSelectedSourceDeckId(deckId);
    const found = allDecks.find((d) => d.id === deckId);
    if (found) {
      setPublishName(found.name);
      setPublishCoverCardId(found.coverCardId ?? pickCoverCardId(found.cardIds) ?? '');
    }
    setPublishError(null);
  };

  const handlePublish = async () => {
    const source = allDecks.find((d) => d.id === selectedSourceDeckId);
    if (!source) {
      setPublishError('Selecciona un mazo de tu lista para compartir.');
      return;
    }
    const trimmedName = publishName.trim();
    if (!trimmedName) {
      setPublishError('Escribe un nombre para publicar el mazo.');
      return;
    }
    if (source.cardIds.length === 0) {
      setPublishError('El mazo seleccionado está vacío.');
      return;
    }

    setPublishing(true);
    setPublishError(null);
    const res = await publishCommunityDeck({
      name: trimmedName,
      description: publishDescription.trim(),
      authorName: authUser?.username ?? (publishAuthor.trim() || 'Invitado'),
      coverCardId:
        (publishCoverCardId && source.cardIds.includes(publishCoverCardId)
          ? publishCoverCardId
          : pickCoverCardId(source.cardIds)) ?? null,
      cardIds: source.cardIds,
    });
    setPublishing(false);

    if (!res.ok || !res.deck) {
      setPublishError(res.error ?? 'No se pudo publicar el mazo.');
      return;
    }

    setDecks((prev) => [res.deck!, ...prev]);
    setPublishDescription('');
    setShowPublishPanel(false);
    setToastMessage(`¡Mazo "${res.deck.name}" compartido con la comunidad!`);
  };

  const handleImportDeck = async (deck: CommunityDeck) => {
    const validCardIds = deck.cardIds.filter((id) => Boolean(getCardById(id)));
    if (validCardIds.length === 0) return;

    const newDeckId = `community-deck-${deck.id}-${Date.now()}`;
    saveDeck({
      id: newDeckId,
      name: deck.name,
      coverCardId: deck.coverCardId ?? undefined,
      cardIds: validCardIds,
    });
    setImportedDeckIds((prev) => ({ ...prev, [deck.id]: newDeckId }));
    setToastMessage(`Mazo "${deck.name}" importado a tu colección de mazos.`);

    const nextCount = await recordCommunityDeckImport(deck.id);
    if (typeof nextCount === 'number') {
      setDecks((prev) =>
        prev.map((d) => (d.id === deck.id ? { ...d, importsCount: nextCount } : d)),
      );
    }
  };

  const handleDeleteDeck = async (deck: CommunityDeck) => {
    const res = await deleteCommunityDeck(deck.id);
    if (res.ok) {
      setDecks((prev) => prev.filter((d) => d.id !== deck.id));
      setToastMessage(`Mazo "${deck.name}" eliminado de la comunidad.`);
    } else {
      setError(res.error ?? 'No se pudo eliminar el mazo.');
    }
  };

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter((d) => {
      if (d.name.toLowerCase().includes(q)) return true;
      if (d.authorName.toLowerCase().includes(q)) return true;
      if (d.description.toLowerCase().includes(q)) return true;
      return d.cardIds.some((id) => getCardById(id)?.name.toLowerCase().includes(q));
    });
  }, [decks, searchQuery]);

  return (
    <div
      className="relative min-h-[calc(100vh-56px)] py-6"
      style={{
        backgroundImage: 'url(/assets/patterns/pattern2.png)',
        backgroundSize: '340px',
      }}
    >
      <div className="pointer-events-none absolute inset-0 bg-[#0b090e]/92" />

      <div className="relative z-10 mx-auto max-w-[1440px] space-y-5 px-4 sm:px-6">
        {/* Header Panel */}
        <div className="jojo-panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="inline-flex items-center gap-1.5 border border-[#060508] bg-[#2952d9] px-2.5 py-0.5 font-mono text-[10px] font-black tracking-[0.2em] text-white uppercase shadow-[2px_2px_0_#060508]">
              <Globe size={12} />
              <span>COMUNIDAD JOJO TCG</span>
            </div>
            <h1 className="mt-2 font-jojo-display text-3xl tracking-wider text-[#f5efe0] uppercase">
              Mazos de la Comunidad
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Comparte tus creaciones con otros jugadores o importa sus mazos directamente a tu colección.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDecks()}
              disabled={loading}
              className="jojo-btn-ink inline-flex items-center gap-1.5 px-3 py-2 font-jojo-heading text-xs tracking-wider uppercase"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Actualizar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowPublishPanel((v) => !v);
                setPublishError(null);
              }}
              className="jojo-btn-primary inline-flex items-center gap-1.5 px-4 py-2 font-jojo-heading text-xs tracking-widest uppercase"
            >
              <Share2 size={14} />
              <span>{showPublishPanel ? 'Cerrar Formulario' : 'Compartir mi Mazo'}</span>
            </button>
          </div>
        </div>

        {/* Toast Feedback */}
        {toastMessage && (
          <div className="flex items-center justify-between gap-3 border-2 border-[#060508] bg-[#00b87c]/20 px-4 py-2.5 text-xs font-bold text-[#00e599] shadow-[3px_3px_0_#060508]">
            <span className="inline-flex items-center gap-2">
              <Check size={15} />
              {toastMessage}
            </span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="font-mono text-[11px] text-zinc-300 hover:text-white"
            >
              OK
            </button>
          </div>
        )}

        {/* Publish Deck Panel */}
        {showPublishPanel && (
          <div className="jojo-panel border-2 border-[#f2c12e] p-5">
            <div className="flex items-center gap-2 font-jojo-heading text-sm tracking-widest text-[#f2c12e] uppercase">
              <Sparkles size={15} />
              <span>Publicar un Mazo en la Comunidad</span>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                  Mazo a compartir
                </label>
                <select
                  value={selectedSourceDeckId}
                  onChange={(e) => handleSelectSourceDeck(e.target.value)}
                  className="w-full border-2 border-[#060508] bg-[#0e0b14] px-3 py-2 text-xs font-bold text-[#f5efe0] focus:border-[#f2c12e] focus:outline-none"
                >
                  {customDecks.length > 0 && (
                    <optgroup label="Mis Mazos Personalizados">
                      {customDecks.map((d) => (
                        <option key={d.id} value={d.id}>
                          ♦ {d.name} ({d.cardIds.length}/{DEFAULT_RULES_CONFIG.maxDeckSize})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Mazos Predefinidos">
                    {allDecks
                      .filter((d) => d.isPreset)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          ★ {d.name} ({d.cardIds.length}/{DEFAULT_RULES_CONFIG.maxDeckSize})
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                  Nombre público del mazo
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={publishName}
                  onChange={(e) => setPublishName(e.target.value)}
                  placeholder="Ej. Combo Stardust + Death 13"
                  className="w-full border-2 border-[#060508] bg-[#0e0b14] px-3 py-2 text-xs font-bold text-[#f2c12e] focus:border-[#f2c12e] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                  Autor
                </label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={Boolean(authUser)}
                  value={authUser ? authUser.username : publishAuthor}
                  onChange={(e) => setPublishAuthor(e.target.value)}
                  placeholder="Tu apodo..."
                  className="w-full border-2 border-[#060508] bg-[#0e0b14] px-3 py-2 text-xs font-bold text-[#f5efe0] disabled:opacity-65 focus:border-[#f2c12e] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
                  Descripción breve (opcional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={publishDescription}
                  onChange={(e) => setPublishDescription(e.target.value)}
                  placeholder="Estrategia, sinergias clave..."
                  className="w-full border-2 border-[#060508] bg-[#0e0b14] px-3 py-2 text-xs text-[#f5efe0] focus:border-[#f2c12e] focus:outline-none"
                />
              </div>
            </div>

            {publishUniqueCards.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-3 border-2 border-[#060508] bg-[#0e0b14] p-2.5">
                {(() => {
                  const previewCard = publishCoverCardId ? getCardById(publishCoverCardId) : undefined;
                  return previewCard ? (
                    <button
                      type="button"
                      onClick={() => openInspector(previewCard.id)}
                      className="shrink-0 transition-transform hover:scale-105"
                    >
                      <CardView card={previewCard} size="xs" showInspectButton={false} foil={false} />
                    </button>
                  ) : null;
                })()}
                <div className="min-w-[220px] flex-1">
                  <label className="mb-1 block font-mono text-[10px] font-bold tracking-wider text-[#f2c12e] uppercase">
                    Carta de portada del mazo
                  </label>
                  <select
                    value={publishCoverCardId}
                    onChange={(e) => setPublishCoverCardId(e.target.value)}
                    className="w-full max-w-sm border-2 border-[#060508] bg-[#181223] px-3 py-2 text-xs font-bold text-[#f5efe0] focus:border-[#f2c12e] focus:outline-none"
                  >
                    {publishUniqueCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {publishError && (
              <div className="mt-3 border border-[#e6194b] bg-[#e6194b]/15 px-3 py-2 text-xs font-semibold text-rose-300">
                {publishError}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">
                {authUser
                  ? `Publicando como ${authUser.username} (podrás eliminarlo cuando quieras).`
                  : 'Modo invitado: cualquiera podrá importar tu mazo.'}
              </span>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublish()}
                className="jojo-btn-primary inline-flex items-center gap-1.5 px-5 py-2 font-jojo-heading text-xs tracking-widest uppercase disabled:opacity-50"
              >
                <Share2 size={13} />
                <span>{publishing ? 'Publicando...' : 'Publicar en la Comunidad'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Filter & Sort Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre de mazo, autor o carta..."
              className="w-full border-2 border-[#060508] bg-[#14101c] py-2 pr-3 pl-9 text-xs text-[#f5efe0] shadow-[2px_2px_0_#060508] focus:border-[#f2c12e] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSort('recent')}
              className={`inline-flex items-center gap-1.5 border-2 border-[#060508] px-3 py-1.5 font-jojo-heading text-xs tracking-wider uppercase shadow-[2px_2px_0_#060508] transition ${
                sort === 'recent'
                  ? 'bg-[#2952d9] text-white'
                  : 'bg-[#1a1425] text-zinc-300 hover:bg-[#241c33]'
              }`}
            >
              <Sparkles size={13} />
              <span>Más Recientes</span>
            </button>
            <button
              type="button"
              onClick={() => setSort('popular')}
              className={`inline-flex items-center gap-1.5 border-2 border-[#060508] px-3 py-1.5 font-jojo-heading text-xs tracking-wider uppercase shadow-[2px_2px_0_#060508] transition ${
                sort === 'popular'
                  ? 'bg-[#e6194b] text-white'
                  : 'bg-[#1a1425] text-zinc-300 hover:bg-[#241c33]'
              }`}
            >
              <Flame size={13} />
              <span>Más Importados</span>
            </button>
          </div>
        </div>

        {/* Error / Loading / Empty States */}
        {error && (
          <div className="border-2 border-[#e6194b] bg-[#e6194b]/15 p-4 text-xs font-semibold text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="jojo-panel p-10 text-center text-sm text-zinc-400">
            Cargando mazos de la comunidad...
          </div>
        ) : filteredDecks.length === 0 ? (
          <div className="jojo-panel p-10 text-center">
            <p className="font-jojo-heading text-lg tracking-wider text-[#f2c12e] uppercase">
              {decks.length === 0
                ? 'Aún no hay mazos publicados'
                : 'No se encontraron mazos con ese filtro'}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {decks.length === 0
                ? '¡Sé el primero en compartir tu mazo con el botón "Compartir mi Mazo"!'
                : 'Prueba con otro término de búsqueda.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredDecks.map((deck) => {
              const coverId = deck.coverCardId ?? pickCoverCardId(deck.cardIds);
              const coverCard = coverId ? getCardById(coverId) : undefined;
              const ownership = getDeckOwnershipSummary(deck.cardIds, progression.ownedCards);
              const isExpanded = expandedDeckId === deck.id;
              const importedLocalId = importedDeckIds[deck.id];
              const isOwner = Boolean(authUser && deck.userId && authUser.id === deck.userId);

              // Group cards by ID for breakdown & list
              const countsById = new Map<string, number>();
              const countsByType: Record<string, number> = {};
              for (const cid of deck.cardIds) {
                countsById.set(cid, (countsById.get(cid) ?? 0) + 1);
                const c = getCardById(cid);
                if (c) countsByType[c.type] = (countsByType[c.type] ?? 0) + 1;
              }
              const groupedCards = Array.from(countsById.entries())
                .map(([cid, qty]) => ({ cid, qty, card: getCardById(cid) }))
                .filter((entry) => Boolean(entry.card));

              return (
                <div
                  key={deck.id}
                  className="jojo-panel flex flex-col justify-between gap-3 p-4 transition hover:border-[#f2c12e]/70"
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      {coverCard && (
                        <button
                          type="button"
                          onClick={() => openInspector(coverCard.id)}
                          title={`Inspeccionar ${coverCard.name}`}
                          className="shrink-0 transition-transform hover:scale-105"
                        >
                          <CardView card={coverCard} size="xs" showInspectButton={false} foil={false} />
                        </button>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="truncate font-jojo-heading text-base tracking-wider text-[#f2c12e] uppercase">
                            {deck.name}
                          </h2>
                          <span className="shrink-0 border border-[#060508] bg-[#1e172a] px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-200">
                            {deck.cardIds.length} cartas
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                          <span className="inline-flex items-center gap-1 font-semibold text-sky-300">
                            <User size={11} />
                            {deck.authorName}
                          </span>
                          {deck.createdAt && <span>· {formatShortDate(deck.createdAt)}</span>}
                          <span>· {deck.importsCount} imp.</span>
                        </div>

                        {deck.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs text-zinc-300">
                            {deck.description}
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <span
                            className={`border border-[#060508] px-2 py-0.5 font-mono text-[10px] font-bold ${
                              ownership.missingCopies === 0
                                ? 'bg-[#00b87c]/20 text-[#00e599]'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {ownership.missingCopies === 0
                              ? `Listo (${ownership.ownedCopies}/${ownership.totalCards})`
                              : `Te faltan ${ownership.missingCopies} carta(s)`}
                          </span>
                          {Object.entries(countsByType).map(([type, count]) => (
                            <span
                              key={type}
                              className="border border-zinc-800 bg-[#130f1a] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                            >
                              {TYPE_LABELS[type] ?? type}: {count}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Expandable Card List */}
                    <button
                      type="button"
                      onClick={() => setExpandedDeckId(isExpanded ? null : deck.id)}
                      className="flex w-full items-center justify-between border border-zinc-800 bg-[#120e19] px-3 py-1.5 text-[11px] font-bold text-zinc-300 transition hover:border-zinc-600 hover:text-white"
                    >
                      <span>Ver lista de cartas ({groupedCards.length} únicas)</span>
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {isExpanded && (
                      <div className="max-h-56 space-y-1 overflow-y-auto border border-zinc-800 bg-[#0d0a12] p-2 text-xs">
                        {groupedCards.map(({ cid, qty, card }) => {
                          const missing = ownership.missingByCardId[cid] ?? 0;
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => openInspector(cid)}
                              className="flex w-full items-center justify-between gap-2 px-2 py-1 text-left transition hover:bg-[#1c1629]"
                            >
                              <span className="truncate text-zinc-200">
                                <span className="mr-1.5 font-mono font-bold text-[#f2c12e]">
                                  {qty}x
                                </span>
                                {card!.name}
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                {missing > 0 && (
                                  <span className="font-mono text-[10px] text-amber-400">
                                    (-{missing})
                                  </span>
                                )}
                                <span className="font-mono text-[10px] text-zinc-500">
                                  {TYPE_LABELS[card!.type]?.slice(0, 4) ?? card!.type}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/80 pt-3">
                    <button
                      type="button"
                      onClick={() => void handleImportDeck(deck)}
                      className="jojo-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 px-3 py-2 font-jojo-heading text-xs tracking-wider uppercase"
                    >
                      {importedLocalId ? <Check size={14} /> : <Download size={14} />}
                      <span>
                        {importedLocalId ? 'Importado (Copiar otra vez)' : 'Importar a mis Mazos'}
                      </span>
                    </button>

                    {importedLocalId && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDeckId(importedLocalId);
                          setScreen('DECK_BUILDER');
                        }}
                        title="Abrir el mazo importado en el Constructor"
                        className="jojo-btn-ink inline-flex items-center gap-1 px-3 py-2 font-jojo-heading text-xs tracking-wider uppercase"
                      >
                        <Wrench size={13} />
                        <span>Editar</span>
                      </button>
                    )}

                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteDeck(deck)}
                        title="Eliminar tu mazo de la comunidad"
                        className="border-2 border-[#060508] bg-[#e6194b]/20 p-2 text-rose-300 transition hover:bg-[#e6194b] hover:text-white"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
