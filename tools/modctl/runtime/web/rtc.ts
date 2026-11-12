'use client';

/**
 * A call's media between browsers: one RTCPeerConnection per other tab in the call (a mesh, up to four people), the
 * "perfect negotiation" pattern so both sides may renegotiate without colliding, a video slot kept from the start so a
 * shared screen replaces the camera without renegotiating, device switching, and a bitrate cap once three or more are in.
 */

export interface Remote {
  connId: string;
  stream: MediaStream;
  state: RTCPeerConnectionState;
}

interface Peer {
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  stream: MediaStream;
  pending: RTCIceCandidateInit[];
  flush?: ReturnType<typeof setTimeout>;
}

export interface MeshOptions {
  self: string;
  ice: RTCIceServer[];
  video: boolean;
  send: (to: string, payload: { description?: RTCSessionDescriptionInit | null; candidates?: RTCIceCandidateInit[] }) => Promise<void>;
  onChange: () => void;
}

export class Mesh {
  local = new MediaStream();
  mic: MediaStreamTrack | null = null;
  cam: MediaStreamTrack | null = null;
  screen: MediaStreamTrack | null = null;
  micOn = true;
  camOn: boolean;
  private peers = new Map<string, Peer>();
  private closed = false;

  constructor(private o: MeshOptions) {
    this.camOn = o.video;
  }

  /** Ask for the microphone (and camera); a camera that can't be had leaves a voice call. */
  async init(): Promise<void> {
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: this.o.video ? { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } } : false });
    } catch (err) {
      if (!this.o.video) throw err;
      media = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.camOn = false;
    }
    this.mic = media.getAudioTracks()[0] ?? null;
    this.cam = media.getVideoTracks()[0] ?? null;
    for (const t of media.getTracks()) this.local.addTrack(t);
    this.o.onChange();
  }

  remotes(): Remote[] {
    return [...this.peers.entries()].map(([connId, p]) => ({ connId, stream: p.stream, state: p.pc.connectionState }));
  }

  private peer(connId: string): Peer {
    const have = this.peers.get(connId);
    if (have) return have;
    const pc = new RTCPeerConnection({ iceServers: this.o.ice });
    // the lower id is the polite one: on a collision it gives way
    const p: Peer = { pc, polite: this.o.self < connId, makingOffer: false, ignoreOffer: false, stream: new MediaStream(), pending: [] };
    this.peers.set(connId, p);
    pc.ontrack = (e) => {
      if (!p.stream.getTracks().includes(e.track)) p.stream.addTrack(e.track);
      e.track.onunmute = () => this.o.onChange();
      this.o.onChange();
    };
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      p.pending.push(e.candidate.toJSON());
      // candidates go in small batches, not one request each
      if (!p.flush)
        p.flush = setTimeout(() => {
          const batch = p.pending.splice(0);
          p.flush = undefined;
          if (batch.length) void this.o.send(connId, { candidates: batch }).catch(() => undefined);
        }, 100);
    };
    pc.onnegotiationneeded = async () => {
      try {
        p.makingOffer = true;
        await pc.setLocalDescription();
        await this.o.send(connId, { description: pc.localDescription?.toJSON() ?? null });
      } catch (err) {
        console.warn('[call] offer', err);
      } finally {
        p.makingOffer = false;
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce();
      this.o.onChange();
    };
    return p;
  }

  private attach(p: Peer): void {
    // the same two slots for every peer: sound, and a picture (camera or screen) even when there is none yet
    const send = this.screen ?? (this.camOn ? this.cam : null);
    const kinds: ['audio' | 'video', MediaStreamTrack | null][] = [
      ['audio', this.mic],
      ['video', send],
    ];
    for (const [kind, track] of kinds) {
      const t = p.pc.getTransceivers().find((x) => x.receiver.track?.kind === kind && x.currentDirection !== 'stopped');
      if (t) {
        t.direction = 'sendrecv';
        void t.sender.replaceTrack(track);
      } else p.pc.addTransceiver(track ?? kind, { direction: 'sendrecv', streams: [this.local] });
    }
    this.cap();
  }

  /** Start talking to a tab already in the call (the one who joins offers). */
  connect(connId: string): void {
    if (this.closed) return;
    const p = this.peer(connId);
    this.attach(p);
  }

  async handle(from: string, description: RTCSessionDescriptionInit | null, candidates: RTCIceCandidateInit[]): Promise<void> {
    if (this.closed) return;
    const p = this.peer(from);
    const pc = p.pc;
    if (description) {
      const collision = description.type === 'offer' && (p.makingOffer || pc.signalingState !== 'stable');
      p.ignoreOffer = !p.polite && collision;
      if (p.ignoreOffer) return;
      await pc.setRemoteDescription(description);
      if (description.type === 'offer') {
        this.attach(p);
        await pc.setLocalDescription();
        await this.o.send(from, { description: pc.localDescription?.toJSON() ?? null });
      }
    }
    for (const c of candidates) {
      try {
        await pc.addIceCandidate(c);
      } catch (err) {
        if (!p.ignoreOffer) console.warn('[call] candidate', err);
      }
    }
  }

  drop(connId: string): void {
    const p = this.peers.get(connId);
    if (!p) return;
    p.pc.close();
    this.peers.delete(connId);
    this.cap();
    this.o.onChange();
  }

  setMic(on: boolean): void {
    this.micOn = on;
    if (this.mic) this.mic.enabled = on;
    this.o.onChange();
  }

  async setCam(on: boolean): Promise<void> {
    if (on && !this.cam) {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } } });
      this.cam = s.getVideoTracks()[0];
      this.local.addTrack(this.cam);
    }
    this.camOn = on;
    if (this.cam) this.cam.enabled = on;
    if (!this.screen) for (const p of this.peers.values()) this.videoSender(p)?.replaceTrack(on ? this.cam : null);
    this.o.onChange();
  }

  private videoSender(p: Peer): RTCRtpSender | undefined {
    return p.pc.getTransceivers().find((t) => t.receiver.track?.kind === 'video')?.sender;
  }

  /** Share the screen in place of the camera; it comes back when sharing stops (here, or from the browser's own bar). */
  async shareScreen(): Promise<void> {
    const test = (window as unknown as { __ccTestDisplay?: () => Promise<MediaStream> }).__ccTestDisplay;
    const s = test ? await test() : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
    this.screen = s.getVideoTracks()[0];
    this.screen.onended = () => void this.stopShare();
    for (const p of this.peers.values()) await this.videoSender(p)?.replaceTrack(this.screen);
    this.o.onChange();
  }

  async stopShare(): Promise<void> {
    if (!this.screen) return;
    this.screen.stop();
    this.screen = null;
    for (const p of this.peers.values()) await this.videoSender(p)?.replaceTrack(this.camOn ? this.cam : null);
    this.o.onChange();
  }

  async devices(): Promise<MediaDeviceInfo[]> {
    return navigator.mediaDevices.enumerateDevices();
  }

  async useDevice(kind: 'audioinput' | 'videoinput', deviceId: string): Promise<void> {
    const s = await navigator.mediaDevices.getUserMedia(kind === 'audioinput' ? { audio: { deviceId: { exact: deviceId } } } : { video: { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 360 } } });
    const track = kind === 'audioinput' ? s.getAudioTracks()[0] : s.getVideoTracks()[0];
    const old = kind === 'audioinput' ? this.mic : this.cam;
    if (old) {
      this.local.removeTrack(old);
      old.stop();
    }
    this.local.addTrack(track);
    if (kind === 'audioinput') {
      this.mic = track;
      track.enabled = this.micOn;
    } else {
      this.cam = track;
      track.enabled = this.camOn;
    }
    for (const p of this.peers.values()) {
      const sender = p.pc.getTransceivers().find((t) => t.receiver.track?.kind === (kind === 'audioinput' ? 'audio' : 'video'))?.sender;
      if (sender && !(kind === 'videoinput' && this.screen)) await sender.replaceTrack(track);
    }
    this.o.onChange();
  }

  /** With three or more people, every picture sent costs everyone: keep each at about half a megabit. */
  private cap(): void {
    const many = this.peers.size >= 2;
    for (const p of this.peers.values()) {
      const sender = this.videoSender(p);
      if (!sender) continue;
      const params = sender.getParameters();
      if (!params.encodings?.length) continue;
      params.encodings[0].maxBitrate = many ? 500_000 : undefined;
      void sender.setParameters(params).catch(() => undefined);
    }
  }

  /** For tests: what each peer has received so far. */
  async stats(): Promise<{ connId: string; state: string; framesDecoded: number; audioBytes: number }[]> {
    const out: { connId: string; state: string; framesDecoded: number; audioBytes: number }[] = [];
    for (const [connId, p] of this.peers) {
      let framesDecoded = 0;
      let audioBytes = 0;
      (await p.pc.getStats()).forEach((r) => {
        if (r.type === 'inbound-rtp' && r.kind === 'video') framesDecoded += r.framesDecoded ?? 0;
        if (r.type === 'inbound-rtp' && r.kind === 'audio') audioBytes += r.bytesReceived ?? 0;
      });
      out.push({ connId, state: p.pc.connectionState, framesDecoded, audioBytes });
    }
    return out;
  }

  close(): void {
    this.closed = true;
    for (const p of this.peers.values()) p.pc.close();
    this.peers.clear();
    for (const t of this.local.getTracks()) t.stop();
    this.screen?.stop();
    this.o.onChange();
  }
}
