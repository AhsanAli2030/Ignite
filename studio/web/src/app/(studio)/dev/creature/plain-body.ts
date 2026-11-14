import type { CreatureBody } from '@/creature';

/**
 * A body that is not two floating hands and a painted face, to show the contract needs nothing of that: a pearl with two eyes that
 * follow `look` and a mouth that opens with `mouth`. No hands. It loads three.js on its own, as a model loader would.
 */
export async function plainBody(): Promise<CreatureBody> {
  const T = await import('three');
  const object = new T.Group(), pearl = new T.MeshStandardMaterial({ color: 0xe9e4d8, roughness: .35 }), dark = new T.MeshBasicMaterial({ color: 0x1a1a1d });
  const body = new T.Mesh(new T.SphereGeometry(1, 40, 28), pearl);
  const eyes = [-1, 1].map((s) => { const e = new T.Mesh(new T.SphereGeometry(.13, 16, 12), dark); e.position.set(s * .32, .22, .93); body.add(e); return e; });
  const mouth = new T.Mesh(new T.SphereGeometry(.16, 16, 12), dark); mouth.position.set(0, -.3, .94); body.add(mouth);
  object.add(body);
  return {
    object, size: { width: 2, height: 2 },
    draw(f) {
      body.position.y = f.lift + Math.sin(f.time * 2.2) * .04;
      body.rotation.set(f.pitch, f.turn, f.roll);
      body.scale.set(1 / Math.sqrt(1 + f.squash * .2), 1 + f.squash * .2, 1 / Math.sqrt(1 + f.squash * .2));
      eyes.forEach((e) => { e.position.x = Math.sign(e.position.x) * .32 + f.look[0] * .08; e.position.y = .22 + f.look[1] * .06; e.scale.y = Math.max(.08, Math.min(1.2, f.open)); });
      mouth.scale.set(1 + f.mouthWide * .4, .3 + f.mouth * 1.6, .5);
    },
    dispose() { body.geometry.dispose(); pearl.dispose(); dark.dispose(); eyes.forEach((e) => e.geometry.dispose()); mouth.geometry.dispose(); },
  };
}
