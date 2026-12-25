import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store/useGameStore';

function buildIceConfig(): RTCConfiguration {
  const servers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
  const turnUrl = import.meta.env.VITE_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: import.meta.env.VITE_TURN_USERNAME || undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
    });
  }
  return { iceServers: servers };
}

const ICE_SERVERS: RTCConfiguration = buildIceConfig();

export function useVoiceChat() {
  const { socket, onlineLobby, playerId } = useGameStore();
  const [voiceActive, setVoiceActive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [voicePeers, setVoicePeers] = useState<Record<string, { active: boolean; muted: boolean }>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

  const closePeer = useCallback((targetId: string) => {
    const pc = peersRef.current.get(targetId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(targetId);
    }
    const el = audioElsRef.current.get(targetId);
    if (el) {
      el.pause();
      el.srcObject = null;
      audioElsRef.current.delete(targetId);
    }
    pendingIceRef.current.delete(targetId);
  }, []);

  const cleanupAll = useCallback(() => {
    for (const id of Array.from(peersRef.current.keys())) {
      closePeer(id);
    }
    pendingIceRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  }, [closePeer]);

  const createPeer = useCallback(
    (targetId: string, initiator: boolean) => {
      if (!socket || !onlineLobby) return null;
      const existing = peersRef.current.get(targetId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current.set(targetId, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket.emit('voice_signal', {
            code: onlineLobby.code,
            fromId: playerId,
            targetId,
            signal: { type: 'ice', candidate: ev.candidate },
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(targetId);
        }
      };

      pc.ontrack = (ev) => {
        let audio = audioElsRef.current.get(targetId);
        if (!audio) {
          audio = new Audio();
          audio.autoplay = true;
          audioElsRef.current.set(targetId, audio);
        }
        audio.srcObject = ev.streams[0];
      };

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            socket.emit('voice_signal', {
              code: onlineLobby.code,
              targetId,
              signal: { type: 'offer', sdp: pc.localDescription },
            });
          })
          .catch(() => {});
      }

      return pc;
    },
    [socket, onlineLobby, closePeer]
  );

  useEffect(() => {
    if (!onlineLobby) {
      cleanupAll();
      setVoiceActive(false);
      setVoicePeers({});
    }
  }, [onlineLobby, cleanupAll]);

  useEffect(() => {
    if (!socket) return;

    const flushIce = async (fromId: string, pc: RTCPeerConnection) => {
      const queued = pendingIceRef.current.get(fromId);
      if (!queued || queued.length === 0) return;
      pendingIceRef.current.delete(fromId);
      for (const cand of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // Ignore stale ICE candidates
        }
      }
    };

    const handleSignal = async ({
      fromId,
      signal,
    }: {
      fromId: string;
      signal: { type: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
    }) => {
      if (!voiceActive) return;
      const pc = createPeer(fromId, false);
      if (!pc) return;

      try {
        if (signal.type === 'offer' && signal.sdp) {
          if (pc.signalingState !== 'stable') {
            if (playerId < fromId) {
              await pc.setLocalDescription({ type: 'rollback' });
            } else {
              return;
            }
          }
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await flushIce(fromId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (onlineLobby) {
            socket.emit('voice_signal', {
              code: onlineLobby.code,
              targetId: fromId,
              signal: { type: 'answer', sdp: pc.localDescription },
            });
          }
        } else if (signal.type === 'answer' && signal.sdp) {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            await flushIce(fromId, pc);
          }
        } else if (signal.type === 'ice' && signal.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            const list = pendingIceRef.current.get(fromId) ?? [];
            if (list.length < 30) {
              list.push(signal.candidate);
              pendingIceRef.current.set(fromId, list);
            }
          }
        }
      } catch {
        // Ignore transient WebRTC negotiation errors
      }
    };

    const handleVoiceStatus = ({
      playerId: pid,
      active,
      muted: isMuted,
    }: {
      playerId: string;
      active: boolean;
      muted: boolean;
    }) => {
      setVoicePeers((prev) => ({ ...prev, [pid]: { active, muted: isMuted } }));
      if (!active) {
        closePeer(pid);
        return;
      }
      if (active && voiceActive && pid !== playerId && pid > playerId) {
        createPeer(pid, true);
      }
    };

    socket.on('voice_signal', handleSignal);
    socket.on('voice_status', handleVoiceStatus);
    return () => {
      socket.off('voice_signal', handleSignal);
      socket.off('voice_status', handleVoiceStatus);
    };
  }, [socket, voiceActive, onlineLobby, playerId, createPeer, closePeer]);

  useEffect(() => {
    return () => cleanupAll();
  }, [cleanupAll]);

  const joinVoice = async () => {
    if (!socket || !onlineLobby) return;
    setPermissionError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      setVoiceActive(true);
      setMuted(false);
      socket.emit('voice_status', {
        code: onlineLobby.code,
        playerId,
        active: true,
        muted: false,
      });
      onlineLobby.seats.forEach((s) => {
        if (!s.isAI && s.id !== playerId && s.connected) {
          createPeer(s.id, true);
        }
      });
    } catch {
      setPermissionError('Microphone access denied or unavailable.');
    }
  };

  const leaveVoice = () => {
    cleanupAll();
    setVoiceActive(false);
    if (socket && onlineLobby) {
      socket.emit('voice_status', {
        code: onlineLobby.code,
        playerId,
        active: false,
        muted: true,
      });
    }
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    if (socket && onlineLobby) {
      socket.emit('voice_status', {
        code: onlineLobby.code,
        playerId,
        active: voiceActive,
        muted: nextMuted,
      });
    }
  };

  return {
    voiceActive,
    muted,
    permissionError,
    voicePeers,
    joinVoice,
    leaveVoice,
    toggleMute,
  };
}
