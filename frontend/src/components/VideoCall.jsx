import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Mic, MicOff, Video, VideoOff, PhoneOff, ScreenShare, Users } from 'lucide-react';

const STUN_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export default function VideoCall({ roomId, onEndCall, mode = 'interview' }) {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [connected, setConnected] = useState(false);
  const [peerCount, setPeerCount] = useState(0);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [callDuration, setCallDuration] = useState(0);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const wsRef = useRef(null);
  const screenStreamRef = useRef(null);
  const localStreamRef = useRef(null);
  const durationTimerRef = useRef(null);

  useEffect(() => {
    startLocalStream();
    connectWebSocket();
    durationTimerRef.current = setInterval(() => {
      setCallDuration(d => d + 1);
    }, 1000);
    return () => {
      cleanup();
    };
  }, [roomId]);

  function cleanup() {
    if (durationTimerRef.current) clearInterval(durationTimerRef.current);
    if (localStreamRef.current) localStreamRef.current.getTracks().forEach(t => t.stop());
    if (screenStreamRef.current) screenStreamRef.current.getTracks().forEach(t => t.stop());
    if (pcRef.current) pcRef.current.close();
    if (wsRef.current) wsRef.current.close();
  }

  async function startLocalStream() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
    } catch (e) {
      console.error('Camera access denied:', e);
      setConnecting(false);
    }
  }

  function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const ws = new WebSocket(`${protocol}//${host}/ws/video/${roomId}`);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnecting(false);
    };

    ws.onmessage = async (event) => {
      const data = JSON.parse(event.data);
      switch (data.type) {
        case 'joined':
          setPeerCount(data.peers.length);
          if (data.peers.length > 0) {
            createOffer(data.peers[0]);
          }
          break;
        case 'offer':
          await handleOffer(data.offer, data.from);
          break;
        case 'answer':
          if (pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
          }
          break;
        case 'ice_candidate':
          if (pcRef.current && data.candidate) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch (e) {
              console.error('ICE candidate error:', e);
            }
          }
          break;
        case 'peer_left':
          setPeerCount(prev => Math.max(0, prev - 1));
          setRemoteStream(null);
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = null;
          }
          break;
      }
    };

    ws.onclose = () => {
      setConnected(false);
    };
  }

  async function createOffer(targetPeer) {
    const pc = new RTCPeerConnection(STUN_SERVERS);
    pcRef.current = pc;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        pc.addTrack(track, localStreamRef.current);
      });
    }

    pc.ontrack = (event) => {
      setRemoteStream(event.streams[0]);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
      setConnected(true);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'ice_candidate',
          target: targetPeer,
          candidate: event.candidate,
        }));
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'connected') {
        setConnected(true);
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      wsRef.current.send(JSON.stringify({
        type: 'offer',
        target: targetPeer,
        offer: pc.localDescription,
      }));
    } catch (e) {
      console.error('Offer error:', e);
    }
  }

  async function handleOffer(offer, fromPeer) {
    const pc = new RTCPeerConnection(STUN_SERVERS);
    pcRef.current = pc;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        pc.addTrack(track, localStreamRef.current);
      });
    }

    pc.ontrack = (event) => {
      setRemoteStream(event.streams[0]);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
      setConnected(true);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'ice_candidate',
          target: fromPeer,
          candidate: event.candidate,
        }));
      }
    };

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      wsRef.current.send(JSON.stringify({
        type: 'answer',
        target: fromPeer,
        answer: pc.localDescription,
      }));
    } catch (e) {
      console.error('Answer error:', e);
    }
  }

  function toggleAudio() {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setAudioMuted(!audioTrack.enabled);
      }
    }
  }

  function toggleVideo() {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setVideoEnabled(videoTrack.enabled);
      }
    }
  }

  async function toggleScreenShare() {
    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach(t => t.stop());
        screenStreamRef.current = null;
      }
      if (localStreamRef.current) {
        const sender = pcRef.current?.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          const newTrack = localStreamRef.current.getVideoTracks()[0];
          await sender.replaceTrack(newTrack);
        }
      }
      setIsScreenSharing(false);
    } else {
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = screenStream;
        const sender = pcRef.current?.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenStream.getVideoTracks()[0]);
        }
        screenStream.getVideoTracks()[0].onended = () => {
          toggleScreenShare();
        };
        setIsScreenSharing(true);
      } catch (e) {
        console.error('Screen share error:', e);
      }
    }
  }

  function endCall() {
    cleanup();
    if (onEndCall) onEndCall();
  }

  function formatDuration(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  return (
    <div className="relative bg-surface-900 rounded-2xl overflow-hidden border border-surface-700/30 shadow-xl">
      {connecting && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-surface-950/80 backdrop-blur-sm">
          <div className="text-center">
            <div className="w-12 h-12 border-2 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-surface-300">Connecting to video room...</p>
          </div>
        </div>
      )}

      <div className="relative bg-black aspect-video">
        {remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-surface-950">
            <div className="text-center">
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-surface-700 to-surface-800 flex items-center justify-center mx-auto mb-3 border border-surface-600/30">
                <Users size={36} className="text-surface-500" />
              </div>
              <p className="text-sm text-surface-500">
                {connected ? 'Waiting for remote video...' : mode === 'interview' ? 'AI Interview Mode' : 'Waiting for participant...'}
              </p>
              {connected && <div className="mt-2 w-2 h-2 bg-emerald-400 rounded-full mx-auto animate-pulse" />}
            </div>
          </div>
        )}

        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2">
          <button
            onClick={toggleAudio}
            className={`p-3 rounded-full transition-all ${
              audioMuted ? 'bg-red-500/80 text-white' : 'bg-surface-800/80 text-white hover:bg-surface-700'
            } backdrop-blur-sm border border-white/10`}
            title={audioMuted ? 'Unmute' : 'Mute'}
          >
            {audioMuted ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <button
            onClick={toggleVideo}
            className={`p-3 rounded-full transition-all ${
              !videoEnabled ? 'bg-red-500/80 text-white' : 'bg-surface-800/80 text-white hover:bg-surface-700'
            } backdrop-blur-sm border border-white/10`}
            title={videoEnabled ? 'Disable Camera' : 'Enable Camera'}
          >
            {videoEnabled ? <Video size={18} /> : <VideoOff size={18} />}
          </button>
          <button
            onClick={toggleScreenShare}
            className={`p-3 rounded-full transition-all ${
              isScreenSharing ? 'bg-brand-500 text-white' : 'bg-surface-800/80 text-white hover:bg-surface-700'
            } backdrop-blur-sm border border-white/10`}
            title={isScreenSharing ? 'Stop Sharing' : 'Share Screen'}
          >
            <ScreenShare size={18} />
          </button>
          <button
            onClick={endCall}
            className="p-3 rounded-full bg-red-500 text-white hover:bg-red-600 transition-all border border-white/10"
            title="End Call"
          >
            <PhoneOff size={18} />
          </button>
        </div>

        <div className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1.5 bg-surface-900/60 backdrop-blur-sm rounded-lg border border-surface-700/30">
          <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
          <span className="text-xs text-white/80">{connected ? 'Connected' : 'Connecting...'}</span>
        </div>

        <div className="absolute top-3 right-3 px-3 py-1.5 bg-surface-900/60 backdrop-blur-sm rounded-lg border border-surface-700/30">
          <span className="text-xs text-white/80 font-mono">{formatDuration(callDuration)}</span>
        </div>

        {localStream && (
          <div className="absolute bottom-20 right-3 w-36 h-24 rounded-lg overflow-hidden border-2 border-surface-700/50 shadow-lg">
            <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent pointer-events-none" />
            <div className="absolute bottom-1 left-2 text-[10px] text-white/60">You</div>
          </div>
        )}
      </div>
    </div>
  );
}
