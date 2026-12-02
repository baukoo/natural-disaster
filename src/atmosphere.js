import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PRESETS = {
  clear:      { top: '#2f7fd6', horizon: '#c4e2f7', fog: '#c3dcef', sun: 2.8, hemi: 1.0, fogFar: 340, cloud: '#ffffff', sunVis: 1 },
  tornado:    { top: '#323b44', horizon: '#6b737c', fog: '#5b636b', sun: 0.45, hemi: 0.65, fogFar: 190, cloud: '#4a4f55', sunVis: 0 },
  earthquake: { top: '#8aa3b8', horizon: '#d8c6a4', fog: '#c8b796', sun: 2.0, hemi: 0.9, fogFar: 230, cloud: '#d8cdb8', sunVis: 0.6 },
  flood:      { top: '#33404c', horizon: '#66727e', fog: '#59656f', sun: 0.4, hemi: 0.6, fogFar: 170, cloud: '#50575e', sunVis: 0 },
  meteors:    { top: '#170f17', horizon: '#9c4024', fog: '#5e3326', sun: 0.35, hemi: 0.5, fogFar: 240, cloud: '#3b2a28', sunVis: 0 },
  acid:       { top: '#323c16', horizon: '#9aa245', fog: '#76803c', sun: 0.5, hemi: 0.65, fogFar: 150, cloud: '#5d6630', sunVis: 0 },
  tsunami:    { top: '#3f5868', horizon: '#8aa2ad', fog: '#7a92a0', sun: 1.0, hemi: 0.8, fogFar: 260, cloud: '#7f8a90', sunVis: 0.3 },
};

const SUN_DIR = new THREE.Vector3(0.55, 0.75, 0.38).normalize();

export class Atmosphere {
  constructor(game) {
    this.g = game;
    const scene = game.scene;
    this.cur = this.makeState(PRESETS.clear);
    this.tgt = this.makeState(PRESETS.clear);

    scene.fog = new THREE.Fog(this.cur.fog.clone(), 50, this.cur.fogFar);
    scene.background = this.cur.fog.clone();

    // cielo degradado
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { top: { value: this.cur.top.clone() }, horizon: { value: this.cur.horizon.clone() }, flash: { value: 0 } },
      vertexShader: `varying vec3 vW; void main(){ vW = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform float flash; varying vec3 vW;
        void main(){ float h = max(vW.y, 0.0); vec3 c = mix(horizon, top, pow(min(h*1.4,1.0), 0.65)); c += vec3(0.75,0.8,1.0)*flash; gl_FragColor = vec4(c,1.0);
        #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), this.skyMat);
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    // sol
    this.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: game.tex.glow, color: 0xfff2d0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    this.sunSprite.scale.setScalar(160);
    scene.add(this.sunSprite);

    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a6b3a, this.cur.hemi);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, this.cur.sun);
    this.sun.position.copy(SUN_DIR).multiplyScalar(120);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -82; sc.right = 82; sc.top = 82; sc.bottom = -82; sc.near = 10; sc.far = 300;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // nubes
    this.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, fog: false });
    this.clouds = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const parts = [];
      const n = 4 + Math.floor(Math.random() * 4);
      for (let j = 0; j < n; j++) {
        const g = new THREE.IcosahedronGeometry(1, 1);
        g.scale(8 + Math.random() * 8, 4 + Math.random() * 3, 7 + Math.random() * 6);
        g.translate((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 14);
        parts.push(g);
      }
      const c = new THREE.Mesh(mergeGeometries(parts), this.cloudMat);
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 260;
      c.position.set(Math.cos(a) * r, 95 + Math.random() * 35, Math.sin(a) * r);
      this.clouds.add(c);
    }
    scene.add(this.clouds);

    this.flash = 0;
    this.thunderQueue = [];
  }

  makeState(p) {
    return {
      top: new THREE.Color(p.top), horizon: new THREE.Color(p.horizon), fog: new THREE.Color(p.fog),
      cloud: new THREE.Color(p.cloud), sun: p.sun, hemi: p.hemi, fogFar: p.fogFar, sunVis: p.sunVis,
    };
  }

  setPreset(name, instant = false) {
    this.tgt = this.makeState(PRESETS[name] || PRESETS.clear);
    if (instant) this.cur = this.makeState(PRESETS[name] || PRESETS.clear);
  }

  lightning() {
    this.flash = 1;
    const d = 0.4 + Math.random() * 2.2;
    this.g.audio.thunder(d);
  }

  update(dt, camPos, underwater) {
    const k = Math.min(1, dt * 0.45);
    const c = this.cur, t = this.tgt;
    c.top.lerp(t.top, k); c.horizon.lerp(t.horizon, k); c.fog.lerp(t.fog, k); c.cloud.lerp(t.cloud, k);
    c.sun += (t.sun - c.sun) * k; c.hemi += (t.hemi - c.hemi) * k; c.fogFar += (t.fogFar - c.fogFar) * k; c.sunVis += (t.sunVis - c.sunVis) * k;

    this.flash = Math.max(0, this.flash - dt * 3.2);
    const fl = this.flash > 0 ? this.flash * (0.6 + Math.random() * 0.4) : 0;

    this.skyMat.uniforms.top.value.copy(c.top);
    this.skyMat.uniforms.horizon.value.copy(c.horizon);
    this.skyMat.uniforms.flash.value = fl * 0.5;
    this.sky.position.copy(camPos);

    const fog = this.g.scene.fog;
    if (underwater) {
      fog.color.set(0x15475c); fog.near = 0.5; fog.far = 26;
      this.g.scene.background.set(0x15475c);
    } else {
      fog.color.copy(c.fog); fog.near = Math.min(50, c.fogFar * 0.2); fog.far = c.fogFar;
      this.g.scene.background.copy(c.fog);
    }

    this.sun.intensity = c.sun;
    this.hemi.intensity = c.hemi + fl * 2.5;
    this.cloudMat.color.copy(c.cloud);
    this.sunSprite.position.copy(camPos).addScaledVector(SUN_DIR, 600);
    this.sunSprite.material.opacity = c.sunVis;
    this.sunSprite.visible = c.sunVis > 0.02;

    for (const cl of this.clouds.children) {
      cl.position.x += dt * 2.2;
      if (cl.position.x > 330) cl.position.x = -330;
    }
  }
}
