import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Coins,
  History,
  Lock,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import {
  AVATAR_CATALOG,
  FRAME_CATALOG,
  SHOP_CATALOG,
  THEME_CATALOG,
  TITLE_CATALOG,
  VICTORY_FX_CATALOG,
  computeProgressionUnlocks,
  normalizeThemeId,
} from '../shared/gameEngine.ts';
import type {
  AvatarId,
  FrameId,
  LanguageCode,
  PlayerTitleId,
  ShopItemCategory,
  ShopItemDef,
  ShopTransactionRecord,
  ThemeId,
  VictoryFxId,
} from '../shared/gameTypes.ts';
import {
  type PublicProfileDoc,
  fetchShopHistory,
  purchaseShopItem,
  updateUserSettings,
} from '../lib/firestoreService.ts';
import { playActionConfirmSound, playPurchaseSound } from '../lib/soundFx.ts';

interface ShopViewProps {
  user: User | null;
  profile: PublicProfileDoc | null;
  language: LanguageCode;
  onThemeChange: (theme: ThemeId) => void;
  onSignIn: () => void;
  onProfileUpdated: () => void;
  onNotify: (msg: string) => void;
}

type ShopCategoryFilter = 'all' | ShopItemCategory;
type ShopSubTab = 'catalog' | 'inventory' | 'history';

const RARITY_STYLES: Record<ShopItemDef['rarity'], string> = {
  comum: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/25',
  raro: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  epico: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/35',
  lendario: 'bg-amber-500/20 text-amber-700 dark:text-[#F5C75E] border-amber-500/40',
};

const RARITY_LABEL: Record<ShopItemDef['rarity'], string> = {
  comum: 'Comum',
  raro: 'Raro',
  epico: 'Épico',
  lendario: 'Lendário',
};

export const ShopView: React.FC<ShopViewProps> = ({
  user,
  profile,
  language,
  onThemeChange,
  onSignIn,
  onProfileUpdated,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<ShopSubTab>('catalog');
  const [filter, setFilter] = useState<ShopCategoryFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [history, setHistory] = useState<ShopTransactionRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const coins = profile?.coins ?? 0;

  useEffect(() => {
    if (subTab !== 'history' || !user) return;
    setHistoryLoading(true);
    void fetchShopHistory(user.uid)
      .then(setHistory)
      .catch(() => setHistory([]))
      .finally(() => setHistoryLoading(false));
  }, [subTab, user?.uid, coins]);

  const unlockedSet = useMemo(() => {
    if (!profile) {
      return new Set<string>([
        'crown_pro',
        'luanda_striker',
        'none',
        'crown_burst',
        'rookie_stop',
        'gold_ultra',
        'light_premium',
        'dark_pro',
        'minimal_pro',
      ]);
    }
    return new Set([
      ...(profile.unlockedCosmetics || []),
      ...computeProgressionUnlocks({
        level: profile.level || 1,
        wins: profile.wins || 0,
        gamesPlayed: profile.gamesPlayed || 0,
        bestScore: profile.bestScore || 0,
        seasonXp: profile.seasonXp || 0,
        mvpCount: profile.personalRecords?.mvpCount || 0,
        reputation: profile.reputation ?? 100,
        achievements: profile.achievements || [],
      }),
    ]);
  }, [profile]);

  const filteredItems = useMemo(
    () => (filter === 'all' ? SHOP_CATALOG : SHOP_CATALOG.filter((item) => item.category === filter)),
    [filter],
  );

  const isEquipped = (item: ShopItemDef): boolean => {
    if (!profile) return false;
    switch (item.category) {
      case 'avatar':
        return profile.avatarId === item.cosmeticId;
      case 'frame':
        return profile.frameId === item.cosmeticId;
      case 'title':
        return profile.titleId === item.cosmeticId;
      case 'fx':
        return profile.victoryFx === item.cosmeticId;
      case 'theme':
        return normalizeThemeId(profile.themeId) === normalizeThemeId(item.cosmeticId);
      default:
        return false;
    }
  };

  const handleEquipCosmetic = async (
    category: ShopItemCategory,
    cosmeticId: string,
    label: string,
  ) => {
    if (!user || !profile) {
      onNotify('Inicia sessão para equipar cosméticos na tua conta.');
      return;
    }
    setBusyId(`${category}_${cosmeticId}`);
    try {
      playActionConfirmSound();
      if (category === 'avatar') {
        await updateUserSettings(user.uid, { avatarId: cosmeticId as AvatarId }, {});
      } else if (category === 'frame') {
        await updateUserSettings(user.uid, { frameId: cosmeticId as FrameId }, {});
      } else if (category === 'title') {
        await updateUserSettings(user.uid, { titleId: cosmeticId as PlayerTitleId }, {});
      } else if (category === 'fx') {
        await updateUserSettings(user.uid, { victoryFx: cosmeticId as VictoryFxId }, {});
      } else if (category === 'theme') {
        const nextTheme = normalizeThemeId(cosmeticId);
        onThemeChange(nextTheme);
        await updateUserSettings(user.uid, { themeId: nextTheme }, { themeId: nextTheme });
      }
      onNotify(`${label} equipado!`);
      onProfileUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao equipar item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (item: ShopItemDef) => {
    await handleEquipCosmetic(item.category, item.cosmeticId, item.name[language]);
  };

  const handlePurchase = async (item: ShopItemDef) => {
    if (!user) {
      onNotify('Inicia sessão para comprar na Loja Prime.');
      return;
    }
    if (coins < item.priceCoins) {
      onNotify(`Precisas de ${item.priceCoins - coins} Moedas Ulevo adicionais.`);
      return;
    }
    setBusyId(item.id);
    try {
      const res = await purchaseShopItem(user, item.id);
      playPurchaseSound();
      if (item.category === 'theme') {
        onThemeChange(normalizeThemeId(res.cosmeticId));
      }
      onNotify(`Compraste ${item.name[language]} por ${res.priceCoins} Moedas!`);
      onProfileUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao processar compra.');
    } finally {
      setBusyId(null);
    }
  };

  const inventoryGroups = useMemo(() => {
    return [
      {
        category: 'avatar' as const,
        heading: 'Avatares Desbloqueados',
        items: AVATAR_CATALOG.filter((a) => unlockedSet.has(a.id)).map((a) => ({
          id: a.id,
          label: a.label,
          glyph: a.glyph,
          equipped: profile?.avatarId === a.id,
        })),
      },
      {
        category: 'frame' as const,
        heading: 'Molduras de Perfil',
        items: FRAME_CATALOG.filter((f) => unlockedSet.has(f.id)).map((f) => ({
          id: f.id,
          label: f.label,
          glyph: '🖼️',
          equipped: profile?.frameId === f.id,
        })),
      },
      {
        category: 'theme' as const,
        heading: 'Temas Ultra',
        items: THEME_CATALOG.filter((t) => unlockedSet.has(t.id)).map((t) => ({
          id: t.id,
          label: t.label[language],
          glyph: '🎨',
          equipped: normalizeThemeId(profile?.themeId) === t.id,
        })),
      },
      {
        category: 'fx' as const,
        heading: 'Efeitos de Vitória',
        items: VICTORY_FX_CATALOG.filter((v) => unlockedSet.has(v.id)).map((v) => ({
          id: v.id,
          label: v.label[language],
          glyph: '🎆',
          equipped: profile?.victoryFx === v.id,
        })),
      },
      {
        category: 'title' as const,
        heading: 'Títulos Competitivos',
        items: TITLE_CATALOG.filter((t) => unlockedSet.has(t.id)).map((t) => ({
          id: t.id,
          label: t.label[language],
          glyph: t.badgeGlyph,
          equipped: profile?.titleId === t.id,
        })),
      },
    ];
  }, [unlockedSet, profile, language]);

  return (
    <div className="space-y-6 animate-room-enter">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[var(--ulevo-surface)] border border-[var(--ulevo-border)] p-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--ulevo-accent)] flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5" />
            Loja Prime 6.10.0 · Economia Virtual Verificada
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--ulevo-text)]">
            Personaliza a Tua Identidade Competitiva
          </h2>
          <p className="text-xs text-[var(--ulevo-muted)] max-w-xl">
            Ganha Moedas Ulevo ao concluir partidas validadas pelo servidor e resgatar missões diárias ou semanais. Todas as transacções são assinadas criptograficamente, sem compras com dinheiro real.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <div className="rounded-xl bg-[var(--ulevo-surface-alt)] border border-[var(--ulevo-accent)]/35 px-4 py-2.5 flex items-center gap-2.5">
              <Coins className="w-5 h-5 text-[var(--ulevo-accent)]" />
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-[var(--ulevo-muted)]">
                  Moedas Ulevo
                </span>
                <span className="font-mono text-lg font-extrabold tabular-nums text-[var(--ulevo-accent)]">
                  {coins}
                </span>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2.5 rounded-xl bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)] font-bold text-xs cursor-pointer min-h-[44px]"
            >
              Entrar com Google para Comprar
            </button>
          )}
        </div>
      </div>

      {/* Economy 6.0 Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-[var(--ulevo-surface)] border border-[var(--ulevo-border)]">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer min-h-[40px] ${
              subTab === 'catalog'
                ? 'bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)]'
                : 'text-[var(--ulevo-muted)] hover:text-[var(--ulevo-text)]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Catálogo Prime ({SHOP_CATALOG.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('inventory')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer min-h-[40px] ${
              subTab === 'inventory'
                ? 'bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)]'
                : 'text-[var(--ulevo-muted)] hover:text-[var(--ulevo-text)]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Inventário ({unlockedSet.size})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer min-h-[40px] ${
              subTab === 'history'
                ? 'bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)]'
                : 'text-[var(--ulevo-muted)] hover:text-[var(--ulevo-text)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Histórico de Transacções
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-500">
          <ShieldCheck className="w-4 h-4" />
          HMAC Servidor + Regras Firestore
        </span>
      </div>

      {subTab === 'catalog' && (
        <>
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: `Todos (${SHOP_CATALOG.length})` },
                { id: 'avatar', label: 'Avatares' },
                { id: 'frame', label: 'Molduras' },
                { id: 'theme', label: 'Temas Ultra' },
                { id: 'fx', label: 'Efeitos Vitória' },
                { id: 'title', label: 'Títulos' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors min-h-[40px] ${
                  filter === tab.id
                    ? 'bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)] border-[var(--ulevo-accent)]'
                    : 'bg-[var(--ulevo-surface)] text-[var(--ulevo-muted)] border-[var(--ulevo-border)] hover:text-[var(--ulevo-text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Shop Catalog Grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map((item) => {
              const unlocked = unlockedSet.has(item.cosmeticId);
              const equipped = isEquipped(item);
              const canAfford = coins >= item.priceCoins;
              const isBusy = busyId === item.id;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[var(--ulevo-surface)] border border-[var(--ulevo-border)] p-5 flex flex-col justify-between gap-4 hover:border-[var(--ulevo-accent)]/60 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl border border-white/15 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${item.accentHex}28, ${item.accentHex}0D)`,
                          borderColor: `${item.accentHex}55`,
                        }}
                      >
                        {item.glyph}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${RARITY_STYLES[item.rarity]}`}
                      >
                        {RARITY_LABEL[item.rarity]}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-[var(--ulevo-text)]">
                        {item.name[language]}
                      </h3>
                      <p className="text-xs text-[var(--ulevo-muted)] mt-1 leading-relaxed">
                        {item.description[language]}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--ulevo-border)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-xs font-bold tabular-nums">
                      <Coins className="w-3.5 h-3.5 text-[var(--ulevo-accent)]" />
                      <span className="text-[var(--ulevo-text)]">{item.priceCoins}</span>
                    </div>

                    {equipped ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300 text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Equipado
                      </span>
                    ) : unlocked ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleEquip(item)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--ulevo-surface-alt)] border border-[var(--ulevo-accent)]/40 text-xs font-bold text-[var(--ulevo-accent)] hover:bg-[var(--ulevo-accent)]/15 cursor-pointer disabled:opacity-50 min-h-[40px]"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {isBusy ? 'A equipar...' : 'Equipar Agora'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || !user || !canAfford}
                        onClick={() => void handlePurchase(item)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors min-h-[40px] ${
                          user && canAfford
                            ? 'bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)] hover:brightness-105 cursor-pointer'
                            : 'bg-[var(--ulevo-surface-alt)] text-[var(--ulevo-muted)] opacity-75 cursor-not-allowed'
                        }`}
                      >
                        {!user || !canAfford ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <ShoppingBag className="w-3.5 h-3.5" />
                        )}
                        {isBusy ? 'A comprar...' : 'Comprar'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {subTab === 'inventory' && (
        <div className="space-y-5">
          {inventoryGroups.map((group) => (
            <div
              key={group.category}
              className="rounded-2xl bg-[var(--ulevo-surface)] border border-[var(--ulevo-border)] p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--ulevo-text)]">
                  {group.heading} ({group.items.length})
                </h3>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {group.items.map((item) => {
                  const busy = busyId === `${group.category}_${item.id}`;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                        item.equipped
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : 'bg-[var(--ulevo-surface-alt)] border-[var(--ulevo-border)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-lg shrink-0">{item.glyph}</span>
                        <span className="text-xs font-semibold text-[var(--ulevo-text)] truncate">
                          {item.label}
                        </span>
                      </div>
                      {item.equipped ? (
                        <span className="text-[11px] font-bold text-emerald-500 shrink-0">
                          Activo
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || !user}
                          onClick={() => void handleEquipCosmetic(group.category, item.id, item.label)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)] text-[11px] font-bold cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {busy ? '...' : 'Equipar'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'history' && (
        <div className="rounded-2xl bg-[var(--ulevo-surface)] border border-[var(--ulevo-border)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--ulevo-text)] flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--ulevo-accent)]" />
              Registo de Transacções & Recompensas
            </h3>
            <span className="text-xs font-mono text-[var(--ulevo-muted)]">
              Saldo actual: {coins} Moedas
            </span>
          </div>

          {!user ? (
            <p className="text-xs text-[var(--ulevo-muted)]">
              Inicia sessão com Google para consultar o registo de compras verificadas e ganhos de Moedas Ulevo.
            </p>
          ) : historyLoading ? (
            <p className="text-xs text-[var(--ulevo-muted)]">A carregar histórico económico...</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-[var(--ulevo-muted)]">
              Ainda não tens transacções registadas nesta sessão. Conclui partidas ou adquire cosméticos no Catálogo Prime!
            </p>
          ) : (
            <div className="space-y-2">
              {history.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl bg-[var(--ulevo-surface-alt)] border border-[var(--ulevo-border)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--ulevo-text)] truncate">{tx.label}</p>
                    <p className="text-[11px] text-[var(--ulevo-muted)] font-mono">
                      {new Date(tx.createdAt).toLocaleString()} · {tx.verified ? 'Assinatura Verificada' : 'Pendente'}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      tx.coinsDelta >= 0 ? 'text-emerald-500' : 'text-amber-500'
                    }`}
                  >
                    {tx.coinsDelta >= 0 ? `+${tx.coinsDelta}` : tx.coinsDelta} Moedas
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

