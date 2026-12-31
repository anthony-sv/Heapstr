// Matrix rain, drawn by a shader. Three layers of falling glyphs; a key sends a ring through them, and a long combo turns them gold.
const GLYPHS = [...'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン0123456789{}<>;:&*+='].slice(0, 64)
const SHADER = `#version 300 es
precision highp float;
uniform vec2 R,M;uniform float P,T,G,Z,L,Q;uniform vec4 K[10];uniform vec4 B;uniform sampler2D A;out vec4 o;
float h(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
vec3 layer(vec2 f,float size,float seed,float ring,float red){
  vec2 c=vec2(size*.86,size),g=floor(f/c),u=fract(f/c);
  float r1=h(vec2(g.x,seed)),r2=h(vec2(g.x+31.,seed+5.));if(r2<.14)return vec3(0);
  float len=20.+34.*r2,v=(g.y-P*(6.+11.*r1))/len+r1*97.,b=fract(v),nx=fract(v+1./len);
  float cell=h(g+seed*7.),idx=floor(63.99*h(vec2(g.x+seed*17.,g.y*1.3+floor(T*(.25+cell*cell*5.)+cell*9.)*7.1)));
  vec2 a=(vec2(mod(idx,8.),floor(idx/8.))+u)/8.;float lod=max(0.,log2(64./(size*Q)));
  float ink=smoothstep(.25,.75,textureLod(A,a,lod).r),halo=textureLod(A,a,lod+2.3).r;
  float body=pow(b,2.4),head=step(nx,b);
  vec3 lo=mix(vec3(0.,.20,.07),vec3(.36,.20,.02),G),mid=mix(vec3(0.,1.,.33),vec3(1.,.72,.16),G),hot=mix(vec3(.82,1.,.88),vec3(1.,.97,.82),G);
  vec3 col=mix(lo,mid,body)*body+hot*head*1.25;
  col+=mid*ring*1.5+hot*ring*ring*.9;col=mix(col,vec3(1.,.10,.09)*(body+red*1.4),clamp(red*1.6,0.,1.));
  return col*(ink+halo*.55*(body*.6+head+ring));
}
void main(){
  vec2 f=vec2(gl_FragCoord.x,R.y*Q-gl_FragCoord.y)/Q,c=R*.5;float ring=0.,red=0.;
  for(int i=0;i<10;i++){if(K[i].z<0.)continue;float t=K[i].z,d=distance(f,K[i].xy),e=exp(-pow((d-t*980.)/52.,2.))*exp(-t*2.5);if(K[i].w>0.)ring=max(ring,e*K[i].w);else red=max(red,e*1.3);}
  if(red>.01)f.x+=red*30.*(h(vec2(floor(f.y/7.),floor(T*24.)))-.5);
  vec2 bd=abs(f-B.xy)-B.zw;float sd=length(max(bd,0.))+min(max(bd.x,bd.y),0.),dim=mix(.13,1.,smoothstep(-10.,150.,sd));
  ring*=mix(.35,1.,dim);
  vec3 s=vec3(0);
  s+=layer((f-c)*(1.-Z*.45)+c+M*5.+vec2(0.,9.),12.,1.,ring*.5,red*.6)*.30;
  s+=layer((f-c)*(1.-Z*.72)+c+M*14.,19.,2.,ring*.8,red)*.55;
  s+=layer((f-c)*(1.-Z*.95)+c+M*34.,33.,3.,ring,red)*.85;
  float vig=1.-.45*dot((f-c)/R,(f-c)/R)*2.;
  s*=vig*dim*L;s=1.-exp(-s*2.1);o=vec4(s+vec3(.002,.020,.010),1.);
}`

/** The 64 glyphs as one picture, mirrored as they are on screen in the films. */
function atlas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512)
  g.fillStyle = '#fff'; g.font = '600 44px "Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'
  GLYPHS.forEach((ch, i) => { g.save(); g.translate((i % 8 + 0.5) * 64, ((i >> 3) + 0.53) * 64); g.scale(-1, 1); g.fillText(ch, 0, 0, 56); g.restore() })
  return c
}

export type Rain = { frame: (dt: number, level: number, box: number[]) => void; hit: (x: number, y: number, combo: number) => void; end: () => void }
/** Null where WebGL 2 is missing: the theme then has a plain background. */
export function rain(canvas: HTMLCanvasElement): Rain | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false })
  if (!gl) return null
  const p = gl.createProgram()
  for (const [type, text] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}'], [gl.FRAGMENT_SHADER, SHADER]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, text); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null }
    gl.attachShader(p, s)
  }
  gl.linkProgram(p); gl.useProgram(p); gl.bindVertexArray(gl.createVertexArray())
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas()); gl.generateMipmap(gl.TEXTURE_2D)
  const at = new Map<string, WebGLUniformLocation | null>(), u = (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)! }
  const hits = new Float32Array(40).fill(-1)
  let next = 0, phase = 40, time = 0, speed = 1, want = 1, gold = 0, goldTo = 0, sharp = Math.min(1.25, devicePixelRatio || 1), slow = 0.016, frames = 0
  return {
    frame(dt, level, box) {
      // Too slow for this computer: draw fewer pixels instead of dropping frames.
      if (dt > 0) { slow += (Math.min(dt, 0.1) - slow) * 0.06; if (++frames > 50 && slow > 0.026 && sharp > 0.4) { sharp *= 0.8; frames = 0; slow = 0.016 } }
      const W = innerWidth, H = innerHeight, q = Math.min(sharp, Math.sqrt(2.1e6 / (W * H))), w = Math.max(1, Math.round(W * q)), h = Math.max(1, Math.round(H * q))
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h) }
      const ease = 1 - Math.exp(-dt * 2)
      speed += (want - speed) * ease; gold += (goldTo - gold) * ease; phase += dt * speed; time += dt
      for (let i = 2; i < 40; i += 4) if (hits[i]! >= 0 && (hits[i]! += dt) > 2.4) hits[i] = -1
      gl.uniform2f(u('R'), W, H); gl.uniform2f(u('M'), 0, 0); gl.uniform1f(u('P'), phase); gl.uniform1f(u('T'), time); gl.uniform1f(u('G'), gold); gl.uniform1f(u('Z'), 0); gl.uniform1f(u('L'), level); gl.uniform1f(u('Q'), w / W)
      gl.uniform4fv(u('K'), hits); gl.uniform4f(u('B'), box[0]!, box[1]!, box[2]!, box[3]!)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    hit(x, y, combo) { want = 1 + Math.min(combo / 70, 2.4); goldTo = combo < 15 ? 0 : Math.min(1, (combo - 14) / 60); if (combo) { hits.set([x, y, 0, 0.35 + Math.min(combo / 150, 0.65)], next * 4); next = (next + 1) % 10 } },
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}
