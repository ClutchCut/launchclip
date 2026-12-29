// What all four shots share: the two of them on their marks and the sky going off behind them.
import { makeChaos } from "/__launchclip/kit/chaos.mjs";

export async function open({ stage, run }, { bus = [0, 0], tortoise = null, war = { middle: [0, 34, -120], wide: 60, tall: 24, deep: 20, every: 0.16, size: [4, 10] } }) {
  stage.scene({ place: "road", actors: { bus: { at: [bus[0], 0, bus[1]] }, ...(tortoise ? { tortoise: { at: [tortoise[0], 0, tortoise[1]], facing: tortoise[2] } } : {}) } });
  await run(0.1);
  const chaos = makeChaos(stage.world.THREE, stage.world.scene);
  const quiet = war ? chaos.war(war) : () => {};
  return { ...stage.world, cinema: stage.cinema, chaos, quiet };
}
/** A meteor on its way down: a burning rock with a tail, `left` seconds before it lands. */
export function makeMeteor({ THREE, scene, chaos }, size = 1.4) {
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), new THREE.MeshStandardMaterial({ color: "#5a2a2a", emissive: "#ff6a1e", emissiveIntensity: 2.2, flatShading: true }));
  scene.add(rock);
  return (left, lands, from = [26, 40, -26]) => {
    rock.visible = left > 0;
    if (!rock.visible) return;
    rock.position.set(...lands.map((value, i) => value + from[i] * left));
    rock.rotation.set(left * 7, left * 5, 0);
    for (let i = 0; i < 2; i += 1) chaos.puff({ from: rock.position.toArray(), size: size * 1.1, lasts: 0.45, push: from.map((value) => value * 0.3), drag: 1 });
  };
}
