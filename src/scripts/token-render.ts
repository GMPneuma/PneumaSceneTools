export type Shape = 'round' | 'hex' | 'square' | 'tech' | 'custom';
export type Frame = {shape: Shape; color: string; custom?: HTMLCanvasElement; mask?: HTMLCanvasElement};
export type View = {x: number; y: number; zoom: number; angle: number; tint?: string; strength?: number; background: string};
export const size = 64;

// Sample concentric circles. A ring has a color or alpha transition at
// roughly the same radius across most angles, unlike a face or silhouette.
export function inspectToken(pixels: Uint8ClampedArray, aspect: number, path: string) {
  const square = Math.abs(aspect - 1) < .06;
  const named = /(?:^|[-_. ])(?:st)?token(?:[-_. ]|$)/i.test(path.split(/[?#]/)[0]!.split('/').pop()!);
  let inside = 0, outside = 0, boundary = 0, best = 0;
  for (let r = 1; r <= 40; r++) {
    let opaque = 0, edges = 0;
    for (let i = 0; i < 96; i++) {
      const angle = i * Math.PI / 48;
      const index = (radius: number) => {
        const x = Math.floor(32 + radius * Math.cos(angle));
        const y = Math.floor(32 + radius * Math.sin(angle));
        return x < 0 || y < 0 || x >= size || y >= size ? -1 : (y * size + x) * 4;
      };
      const a = index(r), b = index(r - 2);
      if (a < 0) continue;
      if (pixels[a+3]! > 150) opaque++;
      if (r >= 21 && r <= 30 && pixels[a+3]! > 150 && pixels[b+3]! > 150 &&
          Math.max(...[0,1,2].map(c => Math.abs(pixels[a+c]! - pixels[b+c]!))) > 42) edges++;
    }
    if (r <= 26) inside += opaque;
    if (r >= 34) outside += opaque;
    if (edges > best) { best = edges; boundary = r - 1; }
  }
  const circular = square && inside > 26 * 86 && outside < 24;
  const border = square && best >= 66;
  const confidence = circular || (border && named) ? 'high' : named || border ? 'medium' : 'low';
  return {confidence, radius: square && best >= 50 ? boundary / 32 : .87};
}

export function analyze(image: HTMLImageElement, path: string) {
  const sample = surface(size);
  const context = sample.getContext('2d')!;
  context.drawImage(image, 0, 0, size, size);
  return inspectToken(context.getImageData(0, 0, size, size).data, image.naturalWidth / image.naturalHeight, path);
}

function surface(width: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = width;
  return canvas;
}

// Flood only the transparent opening containing the center. Detached
// transparent details and the region outside the frame stay empty.
export function customFrame(image: HTMLImageElement, width: number): Frame {
  const custom = surface(width), mask = surface(width);
  const ctx = custom.getContext('2d')!;
  ctx.drawImage(image, 0, 0, width, width);
  const source = ctx.getImageData(0, 0, width, width).data;
  const fill = ctx.createImageData(width, width);
  const queue = new Int32Array(width * width);
  let head = 0, end = 0;
  function visit(i: number) {
    const alpha = i * 4 + 3;
    if (source[alpha]! >= 245 || fill.data[alpha]) return;
    if (i < width || i >= width * (width - 1) || i % width === 0 || i % width === width - 1)
      throw new Error('Use a closed frame with an opaque border and transparent center.');
    fill.data[alpha] = 255;
    queue[end++] = i;
  }
  visit((width + 1) * Math.floor(width / 2));
  if (!end) throw new Error('The frame needs a transparent center.');
  while (head < end) {
    const i = queue[head++]!;
    visit(i-1); visit(i+1); visit(i-width); visit(i+width);
  }
  mask.getContext('2d')!.putImageData(fill, 0, 0);
  return {shape:'custom', color:'', custom, mask};
}

function outline(shape: Shape, radius: number) {
  const path = new Path2D();
  if (shape === 'square') {
    const cut = radius * .64;
    path.moveTo(-cut,-radius);
    path.lineTo(cut,-radius);
    path.lineTo(radius,-cut);
    path.lineTo(radius,cut);
    path.lineTo(cut,radius);
    path.lineTo(-cut,radius);
    path.lineTo(-radius,cut);
    path.lineTo(-radius,-cut);
    path.closePath();
  }
  else if (shape === 'hex') {
    for (let i = 0; i < 6; i++) path.lineTo(radius * Math.cos(i*Math.PI/3), radius * Math.sin(i*Math.PI/3));
    path.closePath();
  } else path.arc(0, 0, radius, 0, 2*Math.PI);
  return path;
}

// Keep the original shape IDs for saved designs. Detail coordinates use a
// 1000-unit canvas, so every ring scales with the chosen export resolution.
function cyberFrame(ctx:CanvasRenderingContext2D, shape:'tech'|'square', color:string) {
  const ink = '#080c13', steel = '#293342', edge = '#697786';
  const plate = (svg:string,fill:string) => {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(svg));
  };
  const rim = (radius:number,width:number,tone:string) => {
    ctx.strokeStyle = tone;
    ctx.lineWidth = width;
    ctx.stroke(outline(shape,radius));
  };
  ctx.save();
  ctx.scale(.002,.002);
  ctx.lineJoin = 'round';
  rim(460,70,ink);
  rim(460,58,steel);
  rim(460,52,ink);
  rim(431,6,color);
  rim(430,2,'#ffffffaa');
  if (shape === 'tech') {
    const arc = (radius:number,start:number,end:number,width:number,tone:string) => {
      ctx.beginPath();
      ctx.arc(0,0,radius,start*Math.PI/180,end*Math.PI/180);
      ctx.lineWidth = width;
      ctx.strokeStyle = tone;
      ctx.stroke();
    };
    // Three offset light rails with fine indexing and recessed optical ports.
    ctx.rotate(-Math.PI/2);
    for (let i=0;i<3;i++) {
      arc(470,5,115,30,color);
      arc(470,5,115,30,'#050812aa');
      arc(478,7,83,13,color);
      arc(481,7,83,3,'#ffffffa8');
      arc(461,36,111,7,color);
      arc(461,75,111,2,'#ffffffcc');
      arc(446,9,50,3,edge);
      arc(446,52,65,3,color);
      for (let j=0;j<9;j++) {
        const angle = 86+j*3.2;
        arc(477,angle,angle+1.8,14,j<6 ? color : edge);
      }
      for (let j=0;j<8;j++) {
        const angle = 9+j*3;
        arc(461,angle,angle+.6,9,'#d2e4f0');
      }
      plate('M426 -24 L457 -55 H487 L498 -41 V41 L487 55 H457 L426 24Z',ink);
      plate('M435 -20 L462 -47 H482 L491 -37 V37 L482 47 H462 L435 20Z',steel);
      plate('M435 -20 L462 -47 H482 L465 -41 L440 -17 V17 L435 20Z',edge);
      plate('M450 0 L470 -27 L490 0 L470 27Z',ink);
      plate('M457 0 L470 -18 L483 0 L470 18Z',color);
      plate('M465 0 L470 -8 L475 0 L470 8Z','#ffffffd9');
      ctx.rotate(2*Math.PI/3);
    }
  } else {
    // Four chamfered armor plates. The diagonal warning bands alternate
    // with recessed vents, keeping the silhouette legible at grid scale.
    rim(476,14,color);
    rim(475,8,'#00000066');
    for (let i=0;i<4;i++) {
      plate('M-298 -496 H298 L264 -456 H128 L111 -439 H-111 L-128 -456 H-264Z',ink);
      plate('M-278 -489 H278 L257 -464 H122 L105 -447 H-105 L-122 -464 H-257Z',steel);
      plate('M-278 -489 H278 L272 -482 H-272Z',edge);
      plate('M-109 -478 H109 L88 -456 H-88Z',ink);
      plate('M-85 -473 H85 L74 -462 H-74Z',color);
      plate('M-85 -473 H85 L82 -470 H-82Z','#ffffffaa');
      for (const side of [-1,1]) {
        ctx.save();
        ctx.scale(side,1);
        plate('M133 -477 H239 L232 -470 H126Z',ink);
        plate('M202 -477 H239 L232 -470 H195Z',color);

        ctx.restore();
      }
      plate('M260 -498 H319 L498 -319 V-260 L451 -307 L442 -304 L304 -442 L307 -451Z',ink);
      plate('M278 -492 H316 L492 -316 V-278 L457 -313 H444 L313 -444 V-457Z',color);
      plate('M278 -492 H316 L492 -316 V-278 L457 -313 H444 L313 -444 V-457Z','#00000038');
      plate('M278 -492 H316 L492 -316 L481 -318 L312 -486 H284Z','#ffffff88');
      plate('M318 -455 L333 -470 L470 -333 L455 -318Z',ink);
      ctx.save();
      ctx.rotate(Math.PI/4);
      if (i%2===0) {
        for (let j=-4;j<=4;j++) {
          ctx.save();
          ctx.translate(j*19,0);
          plate('M-10 -567 H1 L10 -548 H-1Z',color);
          ctx.restore();
        }
      } else {
        ctx.fillStyle = steel;
        ctx.fillRect(-91,-566,182,17);
        for (let j=-3;j<=3;j++) {
          ctx.fillStyle = j===0 ? color : ink;
          ctx.fillRect(j*25-8,-564,16,13);
        }
      }
      ctx.restore();
      plate('M282 -443 L299 -426 L426 -299 L443 -282 L438 -278 L278 -438Z',color);
      ctx.rotate(Math.PI/2);
    }
  }
  ctx.restore();
}

export function paint(canvas: HTMLCanvasElement, image: HTMLImageElement, frame: Frame, view: View) {
  const ctx = canvas.getContext('2d')!;
  const half = canvas.width / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.setTransform(half, 0, 0, half, half, half);
  ctx.save();
  if (!frame.mask) ctx.clip(outline(frame.shape, .94));
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.rotate(view.angle * Math.PI / 180);
  const scale = 2 * view.zoom / Math.min(image.naturalWidth, image.naturalHeight);
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image,-image.naturalWidth/2,-image.naturalHeight/2);
  ctx.restore();
  // Composite against the artwork's alpha before adding either background or frame.
  if (view.tint && view.strength) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = Math.min(1, Math.max(0, view.strength / 100));
    ctx.fillStyle = view.tint;
    ctx.fillRect(-1,-1,2,2);
    ctx.globalAlpha = 1;
  }
  if (view.background) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = view.background;
    ctx.fillRect(-1,-1,2,2);
  }
  ctx.restore();
  if (frame.mask && frame.custom) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(frame.mask,-1,-1,2,2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(frame.custom,-1,-1,2,2);
  } else if (frame.shape === 'tech' || frame.shape === 'square') {
    cyberFrame(ctx,frame.shape,frame.color);
  } else {
    const stroke = (r: number, width: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(outline(frame.shape,r));
    };
    ctx.lineJoin = 'round';
    stroke(.94,.11,'#101419');
    stroke(.94,.076,frame.color);
    stroke(.97,.009,'#ffffff88');
    stroke(.91,.012,'#00000066');
  }
  ctx.restore();
}
