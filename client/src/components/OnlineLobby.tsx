import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Bot, Check, Copy, Play, Trash2, Users } from 'lucide-react';
import { AIDifficulty } from '@uno/shared';
import { useGameStore } from '../store/useGameStore';
import { getAvatarEmoji, UNO_THEMES } from '../themes/themes';

export const OnlineLobby: React.FC = () => {
  const {
    themeId,
    playerId,
    onlineLobby,
    onlineError,
    addOnlineBot,
    removeOnlineSeat,
    updateOnlineRules,
    toggleReady,
    startOnlineGame,
    leaveOnlineRoom,
  } = useGameStore();

  const [copied, setCopied] = useState(false);
  const [botDiff, setBotDiff] = useState<AIDifficulty>('smart');
  const theme = UNO_THEMES[themeId];

  if (!onlineLobby) return null;

  const isHost = onlineLobby.hostId === playerId;
  const inviteUrl = `${window.location.origin}/?room=${onlineLobby.code}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="min-h-dvh flex flex-col items-center justify-center p-4 table-grain"
      style={{ background: theme.tableBg, color: theme.textPrimary }}
    >
      <div
        className="w-full max-w-xl rounded-3xl p-6 sm:p-8 border shadow-2xl backdrop-blur-md"
        style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
      >
        <div className="flex items-center justify-between mb-6">
          <button
            onClick={leaveOnlineRoom}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Leave Room
          </button>
          <span className="text-xs font-bold uppercase tracking-widest opacity-70">
            Online Multiplayer
          </span>
        </div>

        {/* Room Code & QR Code */}
        <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-black/25 border mb-6" style={{ borderColor: theme.surfaceBorder }}>
          <div className="p-2.5 bg-white rounded-2xl shadow">
            <QRCodeSVG value={inviteUrl} size={104} />
          </div>
          <div className="flex-1 text-center sm:text-left">
            <div className="text-xs uppercase tracking-widest opacity-70 mb-1">Room Code</div>
            <div
              className="font-display font-black text-3xl sm:text-4xl tracking-[0.2em] mb-2"
              style={{ color: theme.tableAccent }}
            >
              {onlineLobby.code}
            </div>
            <p className="text-xs mb-3" style={{ color: theme.textMuted }}>
              Friends on other mobiles can scan the QR code or enter this code.
            </p>
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Invite Link Copied!' : 'Copy Invite Link'}
            </button>
          </div>
        </div>

        {/* Players List */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase tracking-wider font-bold opacity-75 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Players ({onlineLobby.seats.length}/6)
            </span>
            {isHost && onlineLobby.seats.length < 6 && (
              <div className="flex items-center gap-1.5">
                <select
                  value={botDiff}
                  onChange={(e) => setBotDiff(e.target.value as AIDifficulty)}
                  className="text-xs bg-black/30 rounded-lg px-2 py-1 border outline-none"
                  style={{ borderColor: theme.surfaceBorder }}
                >
                  <option value="casual">Casual Bot</option>
                  <option value="smart">Smart Bot</option>
                  <option value="ruthless">Ruthless Bot</option>
                </select>
                <button
                  onClick={() => addOnlineBot(botDiff)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5" />+ Bot
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {onlineLobby.seats.map((seat) => (
              <div
                key={seat.id}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/10"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">{getAvatarEmoji(seat.avatar)}</span>
                  <div>
                    <span className="font-bold text-sm">{seat.name}</span>
                    {seat.id === onlineLobby.hostId && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 font-bold">
                        HOST
                      </span>
                    )}
                    {seat.isAI && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-300 font-bold uppercase">
                        AI • {seat.aiDifficulty}
                      </span>
                    )}
                    {seat.ready && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 font-bold">
                        READY
                      </span>
                    )}
                  </div>
                </div>
                {isHost && seat.id !== onlineLobby.hostId && (
                  <button
                    onClick={() => removeOnlineSeat(seat.id)}
                    className="p-1.5 rounded-lg hover:bg-red-500/25 text-red-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* House Rules Toggles (Host Only) */}
        <div className="mb-6 p-3.5 rounded-2xl bg-black/20 border" style={{ borderColor: theme.surfaceBorder }}>
          <div className="text-xs font-bold uppercase tracking-wider opacity-75 mb-2.5">
            Match Rules {isHost ? '' : '(Host Configured)'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isHost}
                checked={onlineLobby.rules.allowStacking}
                onChange={(e) => updateOnlineRules({ allowStacking: e.target.checked })}
              />
              <span>Stacking (+2 on +2)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isHost}
                checked={onlineLobby.rules.sevenZeroRule}
                onChange={(e) => updateOnlineRules({ sevenZeroRule: e.target.checked })}
              />
              <span>7-0 Hand Swap</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isHost}
                checked={onlineLobby.rules.allowWild4Challenge}
                onChange={(e) => updateOnlineRules({ allowWild4Challenge: e.target.checked })}
              />
              <span>Official +4 Challenge</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isHost}
                checked={onlineLobby.rules.targetScore === 500}
                onChange={(e) => updateOnlineRules({ targetScore: e.target.checked ? 500 : 0 })}
              />
              <span>500-Pt Match (vs Quick)</span>
            </label>
          </div>
        </div>

        {onlineError && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-semibold">
            {onlineError}
          </div>
        )}

        {isHost ? (
          <button
            onClick={startOnlineGame}
            disabled={onlineLobby.seats.length < 2}
            className="w-full py-3.5 rounded-2xl font-display font-extrabold text-base text-stone-950 flex items-center justify-center gap-2 shadow-lg disabled:opacity-45 cursor-pointer"
            style={{ backgroundColor: theme.tableAccent }}
          >
            <Play className="w-5 h-5" />
            Start Match ({onlineLobby.seats.length} Players)
          </button>
        ) : (
          <button
            onClick={toggleReady}
            className="w-full py-3.5 rounded-2xl font-display font-extrabold text-base text-stone-950 flex items-center justify-center gap-2 shadow-lg cursor-pointer"
            style={{ backgroundColor: theme.tableAccent }}
          >
            <Check className="w-5 h-5" />
            {onlineLobby.seats.find((s) => s.id === playerId)?.ready
              ? 'Ready! (Waiting for Host)'
              : 'Mark as Ready'}
          </button>
        )}
      </div>
    </div>
  );
};
