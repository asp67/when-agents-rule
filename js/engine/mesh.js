// EngineMesh — UV-mapped primitive builders. Same primitive vocabulary the
// game's procedural models are composed from today (box, cylinder, plane),
// but with texture coordinates so materials from TexGen actually land on them.
// Output: { positions:[x,y,z...], normals:[...], uvs:[u,v...], indices:[...] }.
(function () {
    const EngineMesh = {};

    // Flat ground grid on y=0, centred on the origin, UVs tiled `repeat` times.
    EngineMesh.gridPlane = (size, divisions, repeat) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const step = size / divisions, half = size / 2;
        for (let z = 0; z <= divisions; z++) {
            for (let x = 0; x <= divisions; x++) {
                positions.push(x * step - half, 0, z * step - half);
                normals.push(0, 1, 0);
                uvs.push((x / divisions) * repeat, (z / divisions) * repeat);
            }
        }
        const row = divisions + 1;
        for (let z = 0; z < divisions; z++) {
            for (let x = 0; x < divisions; x++) {
                const a = z * row + x, b = a + 1, c = a + row, d = c + 1;
                indices.push(a, c, b, b, c, d);
            }
        }
        return { positions, normals, uvs, indices };
    };

    // Visual relief only. Keep the simulation's x,z plane and its exact coast.
    // Each RGBA texel holds the four corners of one grid square, in 3.2 cm steps.
    // CPU picking and both vertex shaders use the same b-c diagonal as gridPlane.
    EngineMesh.rollingGround = (size, mapSize) => {
        const heightStep = .032, ceiling = 255 * heightStep;
        const n = Math.min(240, 2 * Math.round(size / 20)), step = size / n;
        const mesh = EngineMesh.gridPlane(size, n, 1);
        const row = n + 1, bytes = new Uint8Array(4 * n * n);
        const heights = new Uint8Array(row * row);
        const {sin, cos, min, max, abs} = Math;
        for (let i = 0; i < heights.length; i++) {
            const x = mesh.positions[i * 3], z = mesh.positions[i * 3 + 2];
            // Broad swells broken up by shorter ridges, tapering to a level beach.
            const bank = min(1, max(0, (mapSize / 2 - 12 - max(abs(x), abs(z))) / 90));
            const u = x * 1.1, v = z * 1.1;
            const h = 2.45 + 1.25 * sin(u*.031 + v*.022 + .55*sin(v*.047))
                + .91 * cos(v*.047 - u*.017 + .43*cos(u*.042))
                + .29 * sin(u*.072 - v*.063) + .14 * cos(u*.094 + v*.059);
            heights[i] = min(255, max(0, Math.round(50 * h * bank*bank*(3 - 2*bank))));
        }
        // Trim only steep ridges. Two passes bound the rise along either axis
        // to 11.2%, keeping both triangles below 16% without raising the beach.
        const rise = Math.floor(.112 * step / heightStep);
        for (let i = row + 1; i < heights.length; i++)
            heights[i] = min(heights[i], min(heights[i-1], heights[i-row]) + rise);
        for (let i = heights.length - row - 2; i >= 0; i--)
            heights[i] = min(heights[i], min(heights[i+1], heights[i+row]) + rise);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const a = j * row + i, k = 4 * (j * n + i);
            bytes[k] = heights[a]; bytes[k+1] = heights[a+1];
            bytes[k+2] = heights[a+row]; bytes[k+3] = heights[a+row+1];
            // Smooth normals for the light, planar triangles for contact.
            if (i && j) {
                mesh.normals[a*3] = (heights[a-1] - heights[a+1]) * heightStep / (2 * step);
                mesh.normals[a*3+2] = (heights[a-row] - heights[a+row]) * heightStep / (2 * step);
            }
        }
        const at = (x,z) => {
            const u = x / step + n/2, v = z / step + n/2;
            if (u <= 0 || v <= 0 || u >= n || v >= n) return 0;
            const i = Math.floor(u), j = Math.floor(v), a = j * row + i;
            const f = u-i, g = v-j;
            return heightStep * (f+g <= 1
                ? heights[a]*(1-f-g) + heights[a+1]*f + heights[a+row]*g
                : heights[a+row+1]*(f+g-1) + heights[a+1]*(1-g) + heights[a+row]*(1-f));
        };
        return { n, step, mesh, bytes, at, hit: groundRay(at,step,ceiling), ceiling };
    };

    function groundRay(at,step,ceiling) {
        const {min,max,abs} = Math;
        // Walk only the ray segment inside the height range. A triangle boundary
        // occurs at an integer grid x, z or x+z. Within it the gap is linear.
        return function hit(eye, dx, dy, dz) {
            const end = -eye[1] / dy;
            let t = max(0, (ceiling - eye[1]) / dy);
            const gap = u => eye[1] + dy*u - at(eye[0]+dx*u, eye[2]+dz*u);
            const crossing = (p,d) => {
                if (abs(d) < 1e-10) return Infinity;
                const cell = (p+d*t)/step;
                const edge = d > 0 ? Math.floor(cell+1e-8)+1 : Math.ceil(cell-1e-8)-1;
                return (edge*step-p)/d;
            };
            let a = gap(t);
            while (t < end && a > 0) {
                const b = min(end, crossing(eye[0], dx), crossing(eye[2], dz), crossing(eye[0]+eye[2], dx+dz));
                if (b <= t) break;
                const h = gap(b);
                if (h <= 0) return t + (b-t) * a / (a-h);
                t = b; a = h;
            }
            return t;
        };
    }

    // Subdivide the original triangles so a house can have a level floor
    // without levelling a whole hillside. Only the renderer owns this grid.
    EngineMesh.settledGround = (size, mapSize) => {
        const base = EngineMesh.rollingGround(size,mapSize);
        const n = base.n*4, row = n+1, step = size/n, ceiling = base.ceiling, unit = ceiling/255;
        const original = new Uint8Array(row*row), bytes = new Uint8Array(n*n*4);
        const coord = i => (i-n/2)*step;
        for (let j=0;j<=n;j++) for (let i=0;i<=n;i++)
            original[j*row+i] = Math.round(base.at(coord(i),coord(j))/unit);
        const heights = original.slice();
        const pack = (i,j) => {
            const k = (j*n+i)*4, a = j*row+i;
            bytes[k]=heights[a]; bytes[k+1]=heights[a+1];
            bytes[k+2]=heights[a+row]; bytes[k+3]=heights[a+row+1];
        };
        for (let j=0;j<n;j++) for (let i=0;i<n;i++) pack(i,j);
        const at = (x,z) => {
            const u=x/step+n/2, v=z/step+n/2;
            if (u<=0 || v<=0 || u>=n || v>=n) return 0;
            const i=Math.floor(u), j=Math.floor(v), a=j*row+i, f=u-i, g=v-j;
            return unit*(f+g<=1 ? heights[a]*(1-f-g)+heights[a+1]*f+heights[a+row]*g
                : heights[a+row+1]*(f+g-1)+heights[a+1]*(1-g)+heights[a+row]*(1-f));
        };

        // A flattened plot can have a steeper skirt than the original
        // hills. Bound both triangles of every cell within reach of the
        // camera's near plane, using the same samples as the vertex shader.
        function maxSlope(x,z,radius) {
            const i0=Math.max(0,Math.floor((x-radius)/step+n/2));
            const j0=Math.max(0,Math.floor((z-radius)/step+n/2));
            const i1=Math.min(n-1,Math.floor((x+radius)/step+n/2));
            const j1=Math.min(n-1,Math.floor((z+radius)/step+n/2));
            let maxSquared=0;
            for(let j=j0;j<=j1;j++) for(let i=i0;i<=i1;i++) {
                const k=4*(j*n+i), a=bytes[k], b=bytes[k+1], c=bytes[k+2], d=bytes[k+3];
                maxSquared=Math.max(maxSquared,(a-b)**2+(a-c)**2,(d-b)**2+(d-c)**2);
            }
            return Math.sqrt(maxSquared)*unit/step;
        }

        // Pads sharing a grid vertex have one common grade. The eased skirt
        // changes only nearby samples, always starting from the untouched map.
        let previous = new Set();
        function grade(pads) {
            const bounds = pads.map(({x,z,ex,ez}) => ({
                i0:Math.floor((x-ex)/step)+n/2, i1:Math.ceil((x+ex)/step)+n/2,
                j0:Math.floor((z-ez)/step)+n/2, j1:Math.ceil((z+ez)/step)+n/2,
                height:base.at(x,z)/unit
            }));
            const groups = bounds.map(p=>[p]);
            for (let a=0;a<groups.length;a++) {
                for (let b=a+1;b<groups.length;b++) {
                    if (groups[a].some(p=>groups[b].some(q=>p.i0<=q.i1 && q.i0<=p.i1 && p.j0<=q.j1 && q.j0<=p.j1))) {
                        groups[a].push(...groups.splice(b,1)[0]);
                        b=a;
                    }
                }
            }
            // Limit the step between neighbours to what the intervening
            // strip can absorb. Keep each lot level, even on a busy street.
            const levels = groups.map(group=>group.reduce((sum,p)=>sum+p.height,0)/group.length);
            const neighbours = [];
            for (let a=0;a<groups.length;a++) for (let b=a+1;b<groups.length;b++) {
                let gap=Infinity;
                for (const p of groups[a]) for (const q of groups[b]) {
                    const x=Math.max(0,p.i0-q.i1,q.i0-p.i1), z=Math.max(0,p.j0-q.j1,q.j0-p.j1);
                    gap=Math.min(gap,Math.hypot(x,z));
                }
                if (gap<12) neighbours.push({a,b,limit:gap*step*.14/unit});
            }
            for (let pass=0;pass<6;pass++) for (const {a,b,limit} of neighbours) {
                const diff=levels[b]-levels[a];
                const shift=Math.sign(diff)*Math.max(0,Math.abs(diff)-limit)/2;
                levels[a]+=shift; levels[b]-=shift;
            }
            const edits = new Map();
            for (const [index,group] of groups.entries()) {
                const h = Math.round(levels[index]);
                for (const p of group) {
                    const skirt = Math.max(6, p.i1-p.i0, p.j1-p.j0);
                    for(let j=Math.max(1,p.j0-skirt);j<=Math.min(n-1,p.j1+skirt);j++)
                        for(let i=Math.max(1,p.i0-skirt);i<=Math.min(n-1,p.i1+skirt);i++) {
                            const t = Math.hypot(Math.max(0,p.i0-i,i-p.i1),Math.max(0,p.j0-j,j-p.j1))/skirt;
                            if (t>=1) continue;
                            const k=j*row+i, w=1-t*t*(3-2*t);
                            const e=edits.get(k) || {sum:0,weight:0,blend:0};
                            // A flat footprint takes priority over nearby skirts.
                            if (w===1) { e.sum=h; e.weight=1; e.blend=1; }
                            else if (e.blend<1) {
                                const weight=w/t;
                                e.sum+=h*weight; e.weight+=weight; e.blend=Math.max(e.blend,w);
                            }
                            edits.set(k,e);
                        }
                }
            }
            const changed = [];
            for (const k of edits.keys()) previous.add(k);
            for (const k of previous) {
                const e=edits.get(k);
                const h=e ? Math.round(original[k]+(e.sum/e.weight-original[k])*e.blend) : original[k];
                if (heights[k]===h) continue;
                heights[k]=h;
                const i=k%row, j=Math.floor(k/row);
                pack(i,j); pack(i-1,j); pack(i,j-1); pack(i-1,j-1);
                changed.push(k);
            }
            previous = new Set(edits.keys());
            return changed;
        }

        // Tiles keep the indices within WebGL 1's unsigned-short range. They
        // share border samples and UVs, including across a freshly graded site.
        // The base hills are linear triangles, four small cells per
        // original edge. Average the light over that span, including
        // across tile borders. Contact and picking keep the exact grid.
        const normalRadius=3;
        function normals(i0,j0,width,out) {
            let k=0;
            const scale=unit/((2*normalRadius)*4);
            const across=b=>heights[b-row]+2*heights[b]+heights[b+row];
            const along=b=>heights[b-1]+2*heights[b]+heights[b+1];
            for(let j=j0;j<=j0+width;j++) for(let i=i0;i<=i0+width;i++) {
                const a=j*row+i;
                const inner=i>=normalRadius && i<=n-normalRadius && j>=normalRadius && j<=n-normalRadius;
                out[k++] = inner ? (across(a-normalRadius)-across(a+normalRadius))*scale : 0;
                out[k++] = 1;
                out[k++] = inner ? (along(a-normalRadius*row)-along(a+normalRadius*row))*scale : 0;
            }
        }
        function tile(i0,j0,width) {
            const mesh=EngineMesh.gridPlane(width*step,width,1);
            const x=coord(i0+width/2), z=coord(j0+width/2);
            for(let k=0;k<mesh.positions.length;k+=3) {
                mesh.positions[k]+=x; mesh.positions[k+2]+=z;
                mesh.uvs[2*k/3]=mesh.positions[k]/size+.5;
                mesh.uvs[2*k/3+1]=mesh.positions[k+2]/size+.5;
            }
            normals(i0,j0,width,mesh.normals);
            return {mesh,x,z};
        }
        return {n,step,ceiling,at,hit:groundRay(at,step,ceiling),grade,tile,normals,normalRadius,maxSlope,bytes,baseN:base.n};
    };

    // Axis-aligned box centred at the origin; every face gets the full [0,1] UV
    // square (so a masonry course reads correctly on each wall).
    EngineMesh.box = (w, h, d) => {
        const x = w / 2, y = h / 2, z = d / 2;
        // face: 4 corners (CCW seen from outside), normal, uv corners
        const faces = [
            { n: [0, 0, 1],  v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]] },     // +Z
            { n: [0, 0, -1], v: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]] }, // -Z
            { n: [1, 0, 0],  v: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]] },     // +X
            { n: [-1, 0, 0], v: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]] }, // -X
            { n: [0, 1, 0],  v: [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]] },     // +Y
            { n: [0, -1, 0], v: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]] }  // -Y
        ];
        const positions = [], normals = [], uvs = [], indices = [];
        const uvq = [[0, 1], [1, 1], [1, 0], [0, 0]];
        faces.forEach((f, fi) => {
            const base = fi * 4;
            f.v.forEach((p, i) => {
                positions.push(p[0], p[1], p[2]);
                normals.push(f.n[0], f.n[1], f.n[2]);
                uvs.push(uvq[i][0], uvq[i][1]);
            });
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        });
        return { positions, normals, uvs, indices };
    };

    // The quoins up one corner of a wall (b1326): n courses of dressed stones, long on
    // the front and short on the side, then the other way round. The corner stands at the
    // origin, the wall's foot at y = 0; sx, sz say which way its two faces look. One
    // mesh for the whole stack, so a corner is one part and not two dozen.
    EngineMesh.quoins = (n, course, sx, sz) => {
        const out = { positions: [], normals: [], uvs: [], indices: [] };
        const put = (w, h, d, x, y, z) => {
            const b = EngineMesh.box(w, h, d), o = out.positions.length / 3;
            for (let i = 0; i < b.positions.length; i += 3) out.positions.push(b.positions[i] + x, b.positions[i + 1] + y, b.positions[i + 2] + z);
            out.normals.push(...b.normals); out.uvs.push(...b.uvs);
            out.indices.push(...b.indices.map(i => i + o));
        };
        for (let i = 0; i < n; i++) {
            const y = 0.1 + course * (i + 0.5), long = i % 2 === 0, a = long ? 0.5 : 0.3, b = long ? 0.3 : 0.5;
            put(a, course - 0.05, 0.05, sx * (0.03 - a / 2), y, sz * 0.02);
            put(0.05, course - 0.05, b, sx * 0.02, y, sz * (0.03 - b / 2));
        }
        return out;
    };

    // The merlons along a wall's top (b1327): n blocks w×h×d spread evenly over len, along
    // x, their feet at y = 0. One mesh for the row, as the quoins are one for a corner.
    EngineMesh.merlons = (len, n, w, h, d) => {
        const out = { positions: [], normals: [], uvs: [], indices: [] };
        const step = n > 1 ? (len - w) / (n - 1) : 0;
        for (let i = 0; i < n; i++) {
            const b = EngineMesh.box(w, h, d), o = out.positions.length / 3, x = -len / 2 + w / 2 + i * step;
            for (let k = 0; k < b.positions.length; k += 3) out.positions.push(b.positions[k] + x, b.positions[k + 1] + h / 2, b.positions[k + 2]);
            out.normals.push(...b.normals); out.uvs.push(...b.uvs);
            out.indices.push(...b.indices.map(j => j + o));
        }
        return out;
    };

    // Y-axis cylinder (or cone when rTop = 0) with side + caps; side UVs wrap
    // around the circumference, caps get a radial square mapping. Emits explicit
    // per-segment triangles — the earlier shared-ring version produced a
    // degenerate strip at a cone's apex (the M0 "invisible pyramid" bug).
    EngineMesh.cylinder = (rTop, rBottom, h, segments) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const half = h / 2;
        const slope = (rBottom - rTop) / h;
        const nl = Math.hypot(1, slope);
        const push = (p, n, uv) => {
            positions.push(p[0], p[1], p[2]);
            normals.push(n[0], n[1], n[2]);
            uvs.push(uv[0], uv[1]);
            return positions.length / 3 - 1;
        };
        for (let i = 0; i < segments; i++) {
            const t0 = (i / segments) * Math.PI * 2;
            const t1 = ((i + 1) / segments) * Math.PI * 2;
            const c0 = Math.cos(t0), s0 = Math.sin(t0);
            const c1 = Math.cos(t1), s1 = Math.sin(t1);
            const n0 = [c0 / nl, slope / nl, s0 / nl];
            const n1 = [c1 / nl, slope / nl, s1 / nl];
            const u0 = i / segments, u1 = (i + 1) / segments;
            const B0 = [c0 * rBottom, -half, s0 * rBottom];
            const B1 = [c1 * rBottom, -half, s1 * rBottom];
            if (rTop > 0) {
                const T0 = [c0 * rTop, half, s0 * rTop];
                const T1 = [c1 * rTop, half, s1 * rTop];
                const a = push(T0, n0, [u0, 0]), b = push(B0, n0, [u0, 1]);
                const c = push(T1, n1, [u1, 0]), d = push(B1, n1, [u1, 1]);
                // CCW seen from outside (winding audit: cross agrees with normals)
                indices.push(a, d, b, a, c, d);
            } else {
                // cone: one triangle per segment, apex normal at the mid-angle
                const tm = (t0 + t1) / 2;
                const nm = [Math.cos(tm) / nl, slope / nl, Math.sin(tm) / nl];
                const a = push([0, half, 0], nm, [(u0 + u1) / 2, 0]);
                const b = push(B0, n0, [u0, 1]);
                const d = push(B1, n1, [u1, 1]);
                indices.push(a, d, b);
            }
        }
        // caps (triangle fans around centre vertices)
        const cap = (r, y, ny) => {
            if (r <= 0) return;
            const centre = push([0, y, 0], [0, ny, 0], [0.5, 0.5]);
            for (let i = 0; i <= segments; i++) {
                const t = (i / segments) * Math.PI * 2;
                const c = Math.cos(t), s = Math.sin(t);
                push([c * r, y, s * r], [0, ny, 0], [0.5 + c * 0.5, 0.5 + s * 0.5]);
            }
            for (let i = 0; i < segments; i++) {
                const p1 = centre + 1 + i, p2 = centre + 2 + i;
                if (ny > 0) indices.push(centre, p2, p1);
                else indices.push(centre, p1, p2);
            }
        };
        cap(rTop, half, 1);
        cap(rBottom, -half, -1);
        return { positions, normals, uvs, indices };
    };

    // A compact core and nine pointed leaves. The same 60 triangles per
    // clump as the old sphere, including the foliage around the silhouette.
    EngineMesh.berryClump = (variant=0) => {
        const mesh=EngineMesh.sphere(1,7,4);
        const {positions,normals,uvs,indices}=mesh;
        for(let i=0;i<9;i++){
            const angle=i*2.4+variant*.83, c=Math.cos(angle), s=Math.sin(angle);
            const el=.16+i*.128, ce=Math.cos(el), se=Math.sin(el);
            const start=positions.length/3;
            // Drape the tips down the crown. The exposed face points up
            // towards the overhead camera and out from the bush.
            for(const [r,t,u,v] of [[.78,0,.5,1],[.96,-.21,0,.5],[1.1,0,.5,0],[.96,.21,1,.5]]){
                const x=r*ce+(r-.96)*se*1.7, y=r*se-(r-.96)*ce*1.7;
                positions.push(c*x-s*t,y,s*x+c*t);
                normals.push(c*ce,se,s*ce);
                uvs.push(u*.26+i*.08,v*.33+.17);
            }
            indices.push(start,start+2,start+1,start,start+3,start+2);
        }
        return mesh;
    };

    // Lat-long sphere; opts.jitter (0..~0.5) displaces vertices radially with a
    // seeded rng — squash/stretch via model scale turns it into boulders,
    // canopies and bushes. Shared vertices keep the jitter watertight.
    EngineMesh.sphere = (r, wSeg = 10, hSeg = 7, opts = {}) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const rand = (window.TexGen && opts.jitter) ? TexGen.rng(opts.seed || 1) : null;
        for (let y = 0; y <= hSeg; y++) {
            const phi = (y / hSeg) * Math.PI;
            const sp = Math.sin(phi), cp = Math.cos(phi);
            for (let x = 0; x <= wSeg; x++) {
                const theta = (x / wSeg) * Math.PI * 2;
                let rr = r;
                if (rand && y > 0 && y < hSeg) {
                    rr = r * (1 + (rand() - 0.5) * (opts.jitter || 0));
                }
                const px = Math.cos(theta) * sp * rr;
                const py = cp * rr;
                const pz = Math.sin(theta) * sp * rr;
                positions.push(px, py, pz);
                const nl = Math.hypot(px, py, pz) || 1;
                normals.push(px / nl, py / nl, pz / nl);
                uvs.push(x / wSeg, y / hSeg);
            }
        }
        // stitch the seam: copy the x=0 vertex of each ring onto x=wSeg so the
        // jittered silhouette stays closed
        const row = wSeg + 1;
        for (let y = 0; y <= hSeg; y++) {
            const a = (y * row) * 3, b = (y * row + wSeg) * 3;
            positions[b] = positions[a];
            positions[b + 1] = positions[a + 1];
            positions[b + 2] = positions[a + 2];
            normals[b] = normals[a];
            normals[b + 1] = normals[a + 1];
            normals[b + 2] = normals[a + 2];
        }
        for (let y = 0; y < hSeg; y++) {
            for (let x = 0; x < wSeg; x++) {
                const a = y * row + x, b = a + 1, c = a + row, d = c + 1;
                // CCW seen from outside (lat-long rings run north→south)
                if (y > 0) indices.push(a, b, c);
                if (y < hSeg - 1) indices.push(b, d, c);
            }
        }
        return { positions, normals, uvs, indices };
    };

    // A closed curved shell. Used for sculpted helmets and crest plumes.
    EngineMesh.dome = (r, segments = 16, rings = 6) => {
        const mesh=EngineMesh.sphere(r,segments,rings*2), count=(rings+1)*(segments+1);
        mesh.positions=mesh.positions.slice(0,count*3);
        mesh.normals=mesh.normals.slice(0,count*3);
        mesh.uvs=mesh.uvs.slice(0,count*2);
        const indices=[];
        for(let i=0;i<mesh.indices.length;i+=3) {
            const tri=mesh.indices.slice(i,i+3);
            if(tri.every(v=>v<count)) indices.push(...tri);
        }
        mesh.positions.push(0,0,0); mesh.normals.push(0,-1,0);mesh.uvs.push(.5,.5);
        for(let i=0;i<=segments;i++) {
            const angle=i/segments*Math.PI*2, x=Math.cos(angle), z=Math.sin(angle);
            mesh.positions.push(x*r,0,z*r);mesh.normals.push(0,-1,0);mesh.uvs.push(x*.5+.5,z*.5+.5);
            if(i<segments) indices.push(count,count+i+1,count+i+2);
        }
        mesh.indices=indices;
        return mesh;
    };

    // One continuous crown, with broad asymmetric lobes and a scalloped silhouette.
    // No intersecting canopy balls and no random per-vertex spikes.
    // fine: the one large crown of an oak. A tree made of several small crowns asks for
    // the coarse one (false), a third of the corners.
    EngineMesh.canopy = (variant = 0, fine = true) => {
        const mesh=fine?EngineMesh.sphere(1,24,16):EngineMesh.sphere(1,14,9);
        for (let i=0;i<mesh.positions.length;i+=3) {
            const x=mesh.positions[i], y=mesh.positions[i+1], z=mesh.positions[i+2];
            const theta=Math.atan2(z,x), ring=Math.sqrt(x*x+z*z);
            const lobe=1 + ring*(0.16*Math.sin(theta*3+variant)+0.13*Math.cos(theta*5-variant));
            mesh.positions[i]=x*lobe*(1+0.10*y)+0.12*y;
            mesh.positions[i+1]=y*(y<0?0.72:0.88)+0.13*ring*Math.sin(theta*3+variant);
            mesh.positions[i+2]=z*lobe*(1+0.10*y);
        }
        // Area-weighted surface normals, welded across the UV seam and poles.
        const sums=new Map(), keys=[];
        for(let i=0;i<mesh.positions.length;i+=3) {
            const key=mesh.positions.slice(i,i+3).map(v=>(Math.abs(v)<1e-5?0:v).toFixed(5)).join(':');
            keys.push(key); if(!sums.has(key)) sums.set(key,[0,0,0]);
        }
        for(let i=0;i<mesh.indices.length;i+=3) {
            const ids=mesh.indices.slice(i,i+3), pts=ids.map(j=>mesh.positions.slice(j*3,j*3+3));
            const n=window.M3D.cross(window.M3D.sub(pts[1],pts[0]),window.M3D.sub(pts[2],pts[0]));
            for(const j of ids) { const sum=sums.get(keys[j]); for(let k=0;k<3;k++) sum[k]+=n[k]; }
        }
        keys.forEach((key,i)=>mesh.normals.splice(i*3,3,...window.M3D.normalize(sums.get(key))));
        return mesh;
    };

    // A cypress's foliage: one tall flame, widest low down and drawn to a point, with a
    // slow twist in its outline. Its height and width are the caller's scale.
    EngineMesh.spindle = (variant = 0) => {
        const mesh=EngineMesh.sphere(1,12,10);
        for (let i=0;i<mesh.positions.length;i+=3) {
            const x=mesh.positions[i], y=mesh.positions[i+1], z=mesh.positions[i+2];
            const ring=Math.sqrt(x*x+z*z);
            if (ring<1e-6) continue;
            const theta=Math.atan2(z,x);
            const wide=Math.pow(ring,0.8)*(1.1-0.4*y)*(1+0.07*Math.sin(theta*4+variant+y*3));
            mesh.positions[i]=x/ring*wide; mesh.positions[i+2]=z/ring*wide;
        }
        // Area-weighted surface normals, welded across the UV seam and poles (as the canopy's are).
        const sums=new Map(), keys=[];
        for(let i=0;i<mesh.positions.length;i+=3) {
            const key=mesh.positions.slice(i,i+3).map(v=>(Math.abs(v)<1e-5?0:v).toFixed(5)).join(':');
            keys.push(key); if(!sums.has(key)) sums.set(key,[0,0,0]);
        }
        for(let i=0;i<mesh.indices.length;i+=3) {
            const ids=mesh.indices.slice(i,i+3), pts=ids.map(j=>mesh.positions.slice(j*3,j*3+3));
            const n=window.M3D.cross(window.M3D.sub(pts[1],pts[0]),window.M3D.sub(pts[2],pts[0]));
            for(const j of ids) { const sum=sums.get(keys[j]); for(let k=0;k<3;k++) sum[k]+=n[k]; }
        }
        keys.forEach((key,i)=>mesh.normals.splice(i*3,3,...window.M3D.normalize(sums.get(key))));
        return mesh;
    };

    // A rock with flat faces (overhaul step A5): a coarse ball pushed in and out corner by
    // corner, its underside cut off so that it sits, and every face lit as one plane --
    // three corners of its own per face, which is what makes it read as broken stone and
    // not as a pebble. Its size is the caller's scale; four variants are four shapes.
    EngineMesh.crag = (variant = 0) => {
        const src=EngineMesh.sphere(1,7,4), P=src.positions, U=src.uvs;
        const push=(x,y,z)=>{ const h=Math.sin(x*12.9898+y*78.233+z*37.719+variant*4.137)*43758.5453; return 0.74+0.5*(h-Math.floor(h)); };
        // Rounded first, so that the two copies of a corner along the ball's seam move alike.
        const at=i=>{ const x=Math.round(P[i*3]*1e4)/1e4, y=Math.round(P[i*3+1]*1e4)/1e4, z=Math.round(P[i*3+2]*1e4)/1e4, r=push(x,y,z);
            return [x*r, Math.max(-0.42,y*r), z*r]; };
        const out={positions:[],normals:[],uvs:[],indices:[]};
        for(let i=0;i<src.indices.length;i+=3) {
            const ids=[src.indices[i],src.indices[i+1],src.indices[i+2]], pts=ids.map(at);
            let n=window.M3D.cross(window.M3D.sub(pts[1],pts[0]),window.M3D.sub(pts[2],pts[0]));
            const length=Math.hypot(n[0],n[1],n[2]);
            if(length<1e-7) continue;                          // the slivers at the poles
            n=n.map(v=>v/length);
            // Outward: away from a point inside the rock.
            const flip=n[0]*(pts[0][0]+pts[1][0]+pts[2][0])+n[1]*(pts[0][1]+pts[1][1]+pts[2][1]-0.6)+n[2]*(pts[0][2]+pts[1][2]+pts[2][2])<0;
            if(flip) n=n.map(v=>-v);
            const base=out.positions.length/3;
            for(const k of (flip?[0,2,1]:[0,1,2])) { out.positions.push(...pts[k]); out.normals.push(...n); out.uvs.push(U[ids[k]*2],U[ids[k]*2+1]); }
            out.indices.push(base,base+1,base+2);
        }
        return out;
    };

    // A loose stone. A short, sloping ridge breaks the top into two shoulders.
    // The six-sided foot is buried, so there is no underside to draw. The same
    // eight faces work at the existing scales of both single stones and beds.
    EngineMesh.stoneChip = (variant = 0) => {
        const mesh = { positions: [], normals: [], uvs: [], indices: [] };
        const skew = (variant - 1) * .14;
        const foot = [[1,-1,.12], [.48+skew,-1,.92], [-.56,-1,.83-skew],
            [-.98,-1,-.12], [-.43+skew,-1,-.93], [.65,-1,-.76-skew]];
        const a = [.47+skew, .93, .12-skew], b = [-.41, .65+skew, -.14];
        const face = (p, q, r) => {
            const n = norm3(cross3(window.M3D.sub(q, p), window.M3D.sub(r, p)));
            for (const v of [p, q, r]) {
                mesh.indices.push(mesh.positions.length / 3);
                mesh.positions.push(...v);
                mesh.normals.push(...n);
                mesh.uvs.push(.5 + .4*v[0], .5 + .4*v[2]);
            }
        };
        for (let i = 0; i < 6; i++) face(i >= 1 && i <= 3 ? b : a, foot[(i + 1) % 6], foot[i]);
        face(a, b, foot[1]);
        face(b, a, foot[4]);
        return mesh;
    };

    // A rocky outcrop (b1342, a stone or gold node; asp67 showed one: a heap of tall, sharp
    // blades of rock leaning together, the highest in the middle). Shards in a row, wider
    // than deep: each a jagged ring at its foot (under the ground), two narrowing rings up
    // it, each pushed off the last, and a peak or a short ridge on top, leaning outward the
    // further out it stands; low blocks at its foot. Every face flat-lit with corners of its own, its texture laid
    // across it in the mesh's units (u along the face level, v up it), so the rock's grain
    // and fissures run over the faces as on stone and do not stretch. From -1 to 1 across,
    // about -0.6 to 0.6 deep, the ground at y 0, the highest peak at 1. Four variants.
    // section (b1344): 'left', 'middle' or 'right' -- only the shards standing in that third
    // across (x < -1/3, between, > 1/3), so a node can lose its sides as it is used up; left
    // out, all of it. The same shards either way: the thirds add up to the whole.
    EngineMesh.outcrop = (variant = 0, section, ore = false) => {
        let seed = 9301 + variant * 4973;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        const out = { positions: [], normals: [], uvs: [], indices: [] };
        let keep = true;
        const tri = (a, b, c) => {
            if (!keep) return;
            let n = window.M3D.cross(window.M3D.sub(b, a), window.M3D.sub(c, a));
            const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-9) return;
            n = n.map(v => v / l);
            // Project once in outcrop space. Fissures now continue over
            // adjacent faces and stay in place when a side is mined away.
            const base = out.positions.length / 3;
            for (const p of [a, b, c]) {
                out.positions.push(p[0], p[1], p[2]); out.normals.push(n[0], n[1], n[2]);
                out.uvs.push(.57*p[0]+.36*p[2]+.12*p[1], .64*p[1]-.23*p[2]+variant*.21);
            }
            out.indices.push(base, base + 1, base + 2);
        };
        // The row of blades, broad and overlapping into one mass; then low blocks before and
        // behind its foot, the rubble a heap of rock has.
        const count = 6 + (variant % 2), shards = [];
        for (let k = 0; k < count; k++) {
            const t = (k + 0.5) / count * 2 - 1 + (rnd() - 0.5) * 0.12, edge = Math.abs(t);   // across, -1..1
            shards.push({ t, edge, cz: (rnd() - 0.5) * 0.36 * (1 - edge * 0.5),
                h: (1 - edge * 0.6) * (0.74 + rnd() * 0.26) * (k === (count >> 1) ? 1 / 0.87 : 1),
                r: 0.3 + rnd() * 0.12 + (1 - edge) * 0.12, lz: (rnd() - 0.5) * 0.18 });
        }
        for (let k = 0; k < 4; k++) {
            const t = (rnd() - 0.5) * 1.3, side = k % 2 ? 1 : -1;
            shards.push({ t, edge: Math.abs(t), cz: side * (0.32 + rnd() * 0.12), h: 0.26 + rnd() * 0.2, r: 0.24 + rnd() * 0.1, lz: side * 0.35 });
        }
        for (const { t, edge, cz: z0, h, r, lz } of shards) {
            const cx = t * 0.74, cz = z0;
            keep = !section || section === (t < -1 / 3 ? 'left' : t > 1 / 3 ? 'right' : 'middle');
            const lean = [Math.sign(t) * edge * 0.3 + (rnd() - 0.5) * 0.12, lz];
            const sides = 5 + (rnd() < 0.5 ? 1 : 0), a0 = rnd() * 6.283;
            const ring = (y, scale, shift) => {
                const pts = [];
                for (let j = 0; j < sides; j++) {
                    const a = a0 + j / sides * 6.283 + (rnd() - 0.5) * 0.5, rr = r * scale * (0.78 + rnd() * 0.44);
                    pts.push([cx + shift[0] + Math.cos(a) * rr, y + (rnd() - 0.5) * 0.08 * h, cz + shift[1] + Math.sin(a) * rr]);
                }
                return pts;
            };
            const rings = [ring(-0.18, 1.12, [0, 0]), ring(h * 0.4, 0.9, [lean[0] * h * 0.4, lean[1] * h * 0.4]), ring(h * (ore ? .68 : .72), ore ? .51 : .58, [lean[0] * h * 0.72, lean[1] * h * 0.72])];
            const tx = cx + lean[0] * h, tz = cz + lean[1] * h;
            // A peak, or a short ridge along the row: blades, not cones.
            // Alternate tapered summits and ridges. Ore has narrower shoulders.
            const ridge = rnd() < (ore ? .35 : .5), rl = r * (ore ? .29 : .35);
            const peaks = ridge ? [[tx - rl, h * 0.97, tz + (rnd() - 0.5) * 0.06], [tx + rl, h, tz]] : [[tx, h, tz]];
            // Rings run from +X towards +Z. Wind by edge order even where
            // a jagged face folds inward past the nominal centre of the rock.
            for (let q = 0; q < 2; q++) {
                const lo = rings[q], hi = rings[q + 1];
                for (let j = 0; j < sides; j++) {
                    const k = (j + 1) % sides;
                    tri(lo[j], hi[k], lo[k]);
                    tri(lo[j], hi[j], hi[k]);
                }
            }
            // Each half-ring meets one end of the ridge. Close it exactly
            // where the adjacent edges change peaks, once on either side.
            const top = rings[2];
            const peak = j => peaks[ridge && Math.cos(a0 + (j + .5) * 2 * Math.PI / sides) > 0 ? 1 : 0];
            let prev = peak(sides - 1);
            for (let j = 0; j < sides; j++) {
                const p = peak(j);
                tri(top[j], p, top[(j + 1) % sides]);
                if (prev !== p) tri(top[j], prev, p);
                prev = p;
            }
        }
        return out;
    };

    // How many metres one repeat of a building's patterned texture covers (b1327). Every
    // face had the whole texture once, whatever its size, so a tower's little roof had as
    // many rows of tiles as a hall's and a gate's bricks were twice a wall's (asp67: "the
    // roof tile change sizes significantly from roof section to roof section"). Bricks,
    // stone courses, tiles, planks and thatch keep one size now. Plaster joined them in b1329:
    // stretched once over a face, its cracks grew with the wall. Rock, leather and cloth have
    // no rows to count: they keep the texture once a face.
    EngineMesh.TEX_METRES = { masonry: 3.0, limestone: 3.0, plaster: 4.0, rooftile: 2.8, neutralRoof: 2.8, wood: 2.7, thatch: 3.2, turf: 3.0 };
    EngineMesh.FLAT_KINDS = ['box', 'prism', 'pyramid', 'frustum', 'quoins', 'merlons', 'ringRoof', 'arcade', 'ringCourse'];
    // A part's texture coordinates at S metres a repeat, in the space it is placed in (m).
    // A flat face is mapped across itself: u along it level, v up its slope, its rows
    // starting at its lowest edge (the eave of a roof, the foot of a wall) and its left
    // end. A round part keeps its own layout, its rows counted round it (a whole number of
    // repeats, or a seam shows) and up it; its caps are mapped across.
    EngineMesh.worldUVs = (src, m, S, kind) => {
        const P = src.positions, N = src.normals, U = src.uvs, n = P.length / 3, uvs = new Array(n * 2);
        const col = c => Math.hypot(m[c * 4], m[c * 4 + 1], m[c * 4 + 2]) || 1;
        if (EngineMesh.FLAT_KINDS.includes(kind)) {
            const s2 = [0, 1, 2].map(c => col(c) ** 2), at = new Array(n * 2), keys = new Array(n), low = new Map();
            for (let i = 0; i < n; i++) {
                const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
                const nx0 = N[i * 3] / s2[0], ny0 = N[i * 3 + 1] / s2[1], nz0 = N[i * 3 + 2] / s2[2];
                const p = [0, 1, 2].map(r => m[r] * px + m[4 + r] * py + m[8 + r] * pz + m[12 + r]);
                let q = [0, 1, 2].map(r => m[r] * nx0 + m[4 + r] * ny0 + m[8 + r] * nz0);
                const ql = Math.hypot(...q) || 1; q = q.map(v => v / ql);
                let tu, tv;
                if (Math.abs(q[1]) > 0.999) { tu = [1, 0, 0]; tv = [0, 0, -1]; }
                else {
                    const l = Math.hypot(q[2], q[0]); tu = [q[2] / l, 0, -q[0] / l];
                    tv = [q[1] * tu[2] - q[2] * tu[1], q[2] * tu[0] - q[0] * tu[2], q[0] * tu[1] - q[1] * tu[0]];
                }
                const a = p[0] * tu[0] + p[1] * tu[1] + p[2] * tu[2], b = p[0] * tv[0] + p[1] * tv[1] + p[2] * tv[2];
                const key = q.map(v => Math.round(v * 100)).join(',');
                at[i * 2] = a; at[i * 2 + 1] = b; keys[i] = key;
                const lo = low.get(key);
                if (!lo) low.set(key, [a, b]); else { if (a < lo[0]) lo[0] = a; if (b < lo[1]) lo[1] = b; }
            }
            for (let i = 0; i < n; i++) {
                const lo = low.get(keys[i]);
                uvs[i * 2] = (at[i * 2] - lo[0]) / S;
                uvs[i * 2 + 1] = 1 - (at[i * 2 + 1] - lo[1]) / S;
            }
            return uvs;
        }
        const sx = col(0), sy = col(1), a = src._args || [];
        if (kind === 'cylinder') {
            const [rT, rB, h] = a, r = (rT + rB) / 2 * sx, len = Math.hypot(h * sy, (rB - rT) * sx);
            const round = Math.max(1, Math.round(2 * Math.PI * r / S)), cap = 2 * Math.max(rT, rB) * sx / S;
            for (let i = 0; i < n; i++) {
                const u = U[i * 2], v = U[i * 2 + 1];
                if (Math.abs(N[i * 3 + 1]) > 0.99999) { uvs[i * 2] = 0.5 + (u - 0.5) * cap; uvs[i * 2 + 1] = 0.5 + (v - 0.5) * cap; }
                // u runs against the cylinder's own angle (b1329): the way a flat face's u runs,
                // level and to the right seen from outside, which the shader's relief assumes.
                else { uvs[i * 2] = -u * round; uvs[i * 2 + 1] = 1 - (1 - v) * len / S; }
            }
            return uvs;
        }
        if (kind === 'sphere' || kind === 'dome') {
            const r = (a[0] || 1) * sx, round = Math.max(1, Math.round(2 * Math.PI * r / S)), arc = Math.PI * r / S;
            for (let i = 0; i < n; i++) { uvs[i * 2] = U[i * 2] * round; uvs[i * 2 + 1] = U[i * 2 + 1] * arc; }
            return uvs;
        }
        for (let i = 0; i < n * 2; i++) uvs[i] = U[i];
        return uvs;
    };

    // Bake TRS into vertices before batching. Bones are applied afterwards, so
    // weapons, hands and armor keep their original animation pivots. metres: the
    // texture's size in the world, for a building's patterned materials (worldUVs).
    EngineMesh.mergeParts = (parts, metres) => {
        const out={positions:[],normals:[],uvs:[],indices:[]};
        for(const part of parts) {
            let src=EngineMesh[part.kind](...part.args);
            const m=part.m, offset=out.positions.length/3;
            if(metres){src=Object.assign({},src,{_args:part.args});src.uvs=EngineMesh.worldUVs(src,m,metres,part.kind);}
            const scale2=[0,1,2].map(c=>m[c*4]**2+m[c*4+1]**2+m[c*4+2]**2);
            for(let i=0;i<src.positions.length;i+=3) {
                const p=src.positions.slice(i,i+3), n=src.normals.slice(i,i+3).map((v,c)=>v/scale2[c]);
                const normal=[];
                for(let r=0;r<3;r++) {
                    out.positions.push(m[r]*p[0]+m[4+r]*p[1]+m[8+r]*p[2]+m[12+r]);
                    normal.push(m[r]*n[0]+m[4+r]*n[1]+m[8+r]*n[2]);
                }
                out.normals.push(...window.M3D.normalize(normal));
            }
            out.uvs.push(...src.uvs);
            out.indices.push(...src.indices.map(i=>i+offset));
        }
        if(out.positions.length/3>65535) throw new Error('Unit batch exceeds WebGL 1 index range');
        return out;
    };

    // The same bake for meshes already built, each through its own matrix (b1082): the
    // resource chunks and a unit's far-zoom model hold meshes, not part recipes. Typed
    // arrays throughout, since a chunk of forest is tens of thousands of vertices.
    EngineMesh.mergeMeshes = (items) => {
        let nv=0, ni=0;
        for(const it of items) { nv+=it.mesh.positions.length/3; ni+=it.mesh.indices.length; }
        if(nv>65535) throw new Error('Batch exceeds WebGL 1 index range');
        const positions=new Float32Array(nv*3), normals=new Float32Array(nv*3), uvs=new Float32Array(nv*2), indices=new Uint16Array(ni);
        let v=0, k=0;
        for(const {mesh, m} of items) {
            const P=mesh.positions, N=mesh.normals, U=mesh.uvs, I=mesh.indices, n=P.length/3;
            const s0=m[0]*m[0]+m[1]*m[1]+m[2]*m[2]||1, s1=m[4]*m[4]+m[5]*m[5]+m[6]*m[6]||1, s2=m[8]*m[8]+m[9]*m[9]+m[10]*m[10]||1;
            for(let i=0;i<n;i++) {
                const a=i*3, o=(v+i)*3, px=P[a], py=P[a+1], pz=P[a+2];
                positions[o]=m[0]*px+m[4]*py+m[8]*pz+m[12];
                positions[o+1]=m[1]*px+m[5]*py+m[9]*pz+m[13];
                positions[o+2]=m[2]*px+m[6]*py+m[10]*pz+m[14];
                const nx=N[a]/s0, ny=N[a+1]/s1, nz=N[a+2]/s2;
                const x=m[0]*nx+m[4]*ny+m[8]*nz, y=m[1]*nx+m[5]*ny+m[9]*nz, z=m[2]*nx+m[6]*ny+m[10]*nz;
                const l=Math.hypot(x,y,z)||1;
                normals[o]=x/l; normals[o+1]=y/l; normals[o+2]=z/l;
            }
            for(let i=0;i<n*2;i++) uvs[v*2+i]=U[i];
            for(let j=0;j<I.length;j++) indices[k+j]=I[j]+v;
            v+=n; k+=I.length;
        }
        return {positions,normals,uvs,indices};
    };

    // A finished mesh set down in the world for good (build 1522): its corners through m, and with
    // each the height of the plot it stands on (`bones`: the slot a unit uses for its limbs).
    EngineMesh.placed = (mesh, m, foundation) => {
        const P=mesh.positions, N=mesh.normals, n=P.length/3;
        const positions=new Float32Array(n*3), normals=N?new Float32Array(n*3):null;
        const s=[0,4,8].map(c=>m[c]*m[c]+m[c+1]*m[c+1]+m[c+2]*m[c+2]||1);
        for(let o=0;o<n*3;o+=3) {
            const x=P[o], y=P[o+1], z=P[o+2];
            for(let r=0;r<3;r++) positions[o+r]=m[r]*x+m[4+r]*y+m[8+r]*z+m[12+r];
            if(!N) continue;
            const a=N[o]/s[0], b=N[o+1]/s[1], c=N[o+2]/s[2];
            const u=m[0]*a+m[4]*b+m[8]*c, v=m[1]*a+m[5]*b+m[9]*c, w=m[2]*a+m[6]*b+m[10]*c, l=Math.hypot(u,v,w)||1;
            normals[o]=u/l; normals[o+1]=v/l; normals[o+2]=w/l;
        }
        return {positions,normals,uvs:mesh.uvs&&!ArrayBuffer.isView(mesh.uvs)?Float32Array.from(mesh.uvs):mesh.uvs,indices:mesh.indices,bones:new Float32Array(n).fill(foundation)};
    };

    // Rounded uppers, broad planar sole; the resting sole overlaps ground by 0.02.
    EngineMesh.shoe = (width=.23,height=.20,length=.38,segments=10,rings=8) => {
        const out=EngineMesh.sphere(1,segments,rings);
        for(let i=0;i<out.positions.length;i+=3){
            const y=out.positions[i+1];
            out.positions[i]*=width/2;out.positions[i+2]*=length/2;
            out.positions[i+1]=(Math.max(-.6,y)+.6)*height/1.6-.02;
            if(y<=-.6){out.normals[i]=0;out.normals[i+1]=-1;out.normals[i+2]=0;}
            else {
                const n=window.M3D.normalize([out.normals[i]/(width/2),out.normals[i+1]/(height/1.6),out.normals[i+2]/(length/2)]);
                out.normals.splice(i,3,...n);
            }
        }
        return out;
    };

    // Leaf cards (b1348). asp67 on the textured crowns of b1347: the texture "bulks and
    // stretches and just gets distorted" on the meshes. A crown is now built the way most
    // games build trees: many small cards, each the picture of a spray of leaves cut out by
    // its transparency (TexGen.leafAtlas / needleAtlas), stood round a dark core so that no
    // sky shows through the gaps. Their normals point out of the crown and out of their own
    // clump, so the crown is lit as one lumpy body and not card by card. Both faces of a
    // card are drawn (the atlas's texture is _twoSided). The atlas has four cells: a lit
    // spray, the same spray in shade (for the inside and the underside), a solid fill (the
    // core) and one more (a palm's frond).
    EngineMesh.LEAF_CELLS = { lit: [.02, .02, .48, .48], shade: [.52, .02, .98, .48], fill: [.02, .52, .48, .98], extra: [.52, .52, .98, .98] };
    const cardRng = seed => { let s = Math.imul(seed + 1, 2654435761) >>> 0 || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
    const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    // A cell of the atlas, for u and v in 0..1 across it.
    const cellUv = (cell, u, v) => [cell[0] + u * (cell[2] - cell[0]), cell[1] + v * (cell[3] - cell[1])];
    // A quad by its four corners, each triangle wound to face the way its corners' normals do.
    const cardInto = (out, P, UV, N) => {
        const base = out.positions.length / 3;
        for (let k = 0; k < 4; k++) { out.positions.push(...P[k]); out.normals.push(...N[k]); out.uvs.push(...UV[k]); }
        for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
            const f = cross3(P[b].map((v, i) => v - P[a][i]), P[c].map((v, i) => v - P[a][i]));
            const n = [0, 1, 2].map(i => N[a][i] + N[b][i] + N[c][i]);
            if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0) out.indices.push(base + a, base + b, base + c);
            else out.indices.push(base + a, base + c, base + b);
        }
    };
    // A strip of cards along a spine (a conifer's spray, a palm's frond): `across` is the half
    // width at each spine point; u runs along the spine, v across.
    const stripInto = (out, cell, spine, across, normal) => {
        for (let k = 0; k + 1 < spine.length; k++) {
            const s0 = k / (spine.length - 1), s1 = (k + 1) / (spine.length - 1);
            const P = [spine[k].map((v, i) => v - across[k][i]), spine[k + 1].map((v, i) => v - across[k + 1][i]),
                spine[k + 1].map((v, i) => v + across[k + 1][i]), spine[k].map((v, i) => v + across[k][i])];
            cardInto(out, P, [cellUv(cell, s0, 0), cellUv(cell, s1, 0), cellUv(cell, s1, 1), cellUv(cell, s0, 1)], [normal(k), normal(k + 1), normal(k + 1), normal(k)]);
        }
    };
    // A mesh's corners moved into a cell of the atlas (a core in the solid fill).
    const intoCell = (mesh, cell, scale) => ({
        positions: mesh.positions.map((v, i) => v * scale[i % 3]), normals: mesh.normals.slice(), indices: mesh.indices.slice(),
        uvs: mesh.uvs.map((v, i) => i % 2 ? cell[1] + Math.min(1, Math.max(0, v)) * (cell[3] - cell[1]) : cell[0] + Math.min(1, Math.max(0, v)) * (cell[2] - cell[0]))
    });
    // The canopy's own outline (EngineMesh.canopy) for a point of the unit ball.
    const crownPoint = (x, y, z, variant) => {
        const theta = Math.atan2(z, x), ring = Math.sqrt(x * x + z * z);
        const lobe = 1 + ring * (0.16 * Math.sin(theta * 3 + variant) + 0.13 * Math.cos(theta * 5 - variant));
        return [x * lobe * (1 + 0.10 * y) + 0.12 * y, y * (y < 0 ? 0.72 : 0.88) + 0.13 * ring * Math.sin(theta * 3 + variant), z * lobe * (1 + 0.10 * y)];
    };

    // A clump of leaf cards round a point of a crown: per cards about centre, facing out
    // along `outward` and every way about it; the first lies deeper and in shade (the clump's
    // own depth). normal(p): a corner's normal, which lights the crown as one body.
    // lift: how far out of the clump's centre a card stands, jitter: how far it strays, both
    // in card sizes. An attached crown (b1354, the oak's) keeps them on the core.
    const clumpInto = (out, rand, centre, outward, size, per, normal, shaded, spread = 1.4, lift = .25, jitter = .9) => {
        const C = EngineMesh.LEAF_CELLS;
        for (let k = 0; k < per; k++) {
            const deep = k === 0 && per > 1, j = [rand() - .5, rand() - .5, rand() - .5];
            const at = centre.map((v, q) => v - outward[q] * size * (deep ? .5 : 0) + j[q] * size * jitter + outward[q] * size * lift);
            const face = norm3(outward.map((v, q) => v + j[q] * spread + (q === 1 ? .3 : 0)));
            const side = norm3(cross3(face, Math.abs(face[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), up = cross3(side, face);
            const spin = rand() * 6.283, s = size * (.85 + rand() * .4), cs = Math.cos(spin) * s, sn = Math.sin(spin) * s;
            const a = side.map((v, q) => v * cs + up[q] * sn), b = side.map((v, q) => -v * sn + up[q] * cs);
            const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => at.map((v, i) => v + a[i] * p + b[i] * q));
            const cell = deep || shaded ? C.shade : C.lit, flip = rand() < .5;
            cardInto(out, P, [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => cellUv(cell, flip ? 1 - u : u, v)), P.map(normal));
        }
    };
    const appendInto = (out, mesh, at) => {
        const base = out.positions.length / 3;
        for (let i = 0; i < mesh.positions.length; i++) out.positions.push(mesh.positions[i] + at[i % 3]);
        out.normals.push(...mesh.normals); out.uvs.push(...mesh.uvs); out.indices.push(...mesh.indices.map(i => i + base));
    };

    // An oak's crown in masses (b1349; asp67: the oaks "getting closer, but still far from
    // perfect"; his oak is a few great masses of leaves with gaps between, not one ball): one
    // high in the middle and three or four round it lower down, as [x, y, z, radius] in the
    // crown's unit space. The renderer runs a limb from the trunk into each.
    EngineMesh.oakMasses = (variant = 0) => {
        const n = variant % 2 ? 3 : 4, out = [[.04 * (variant - 1.5), .42, 0, .54]];
        for (let k = 0; k < n; k++) {
            const a = k / n * 6.283 + variant * .9;
            out.push([Math.cos(a) * .74, -.2 + (k % 2) * .2, Math.sin(a) * .74, (n === 3 ? .46 : .41) + ((k + variant) % 3) * .03]);
        }
        return out;
    };
    // How many leaf cards an oak and an oakling carry, and how big (per: cards a clump; an oak's
    // clumps are per unit of a mass's radius). b1355 (asp67: enough cards to cover the core,
    // at a frame rate that holds): measured by rendering both crowns from 32 game views (pitch
    // 15-60 degrees, 8 ways round) with the atlas's cut-out, counting where the dark core shows.
    // b1354's oak (38/4/.193) showed it on 2.4 % of the crown, its oakling (22/3/.213) on 41 %:
    // the oakling's ball is far larger for its cards. Now 0.5 % each (worst view 1.1 and 1.7 %).
    // The oak keeps its count, its cards a little larger (four fifths of b1353's, not two thirds:
    // the same cover from cards of two thirds takes some 2400 corners an oak); the oakling's as
    // large in the world as the oak's, twice as many. No frame-time change measurable.
    // b1356 (asp67, on a steep view: "the bushes still need fixing ... on larger trees it still
    // does not quite cover everything from every angle"; the larger tree an olive): an olive's
    // crowns and a bush's lie on their core as the oakling's do, and every view the camera can
    // take is measured (pitch 5-89 degrees). The olive's showed its core on 9.5 % of a crown,
    // a bush's on 11 % (26 % from low down); now 0.4 and 0.5 % (worst view 2.8 and 3.9 %, both
    // from 5 degrees, under the crown). The oak and the oakling stay at 0.6 % over these views.
    EngineMesh.LEAF_TUNE = { oak: { clumps: 38, per: 4, size: .23 }, oakling: { clumps: 44, per: 3, size: .37 },
        olive: { clumps: 48, per: 3, size: .44 }, shrub: { clumps: 18, per: 4, size: .52 } };
    const oakCrown = variant => {
        const C = EngineMesh.LEAF_CELLS, rand = cardRng(variant * 31 + 101), out = { positions: [], normals: [], uvs: [], indices: [] };
        for (const [mx, my, mz, r] of EngineMesh.oakMasses(variant)) {
            const m = [mx, my, mz];
            appendInto(out, intoCell(EngineMesh.sphere(1, 7, 5), C.fill, [r * .7, r * .62, r * .7]), m);
            // b1354 (asp67: the leaves too big, floating, too few): twice the clumps of cards
            // two thirds the size, on the core's surface and lying along it, none standing off.
            const T = EngineMesh.LEAF_TUNE.oak, clumps = Math.round(r * T.clumps);
            for (let c = 0; c < clumps; c++) {
                const y = .95 - (c + .5) / clumps * 1.6, ring = Math.sqrt(Math.max(0, 1 - y * y)), th = c * 2.39996 + variant + mx * 3;
                const dir = norm3([ring * Math.cos(th), y, ring * Math.sin(th)]), centre = m.map((v, q) => v + dir[q] * r * (q === 1 ? .66 : .74));
                const normal = p => { const o = norm3(p.map((w, i) => w - m[i])), g = norm3(p); return norm3(o.map((v, i) => v * .62 + g[i] * .38)); };
                clumpInto(out, rand, centre, dir, T.size, T.per, normal, y < -.3 || (my < 0 && rand() < .2), .7, 0, .5);
            }
        }
        return out;
    };

    // ---- the crowns that stand for their photographs (js/engine/treephotos.js) ----
    // After asp67's pictures of 27 December 2026: an oak alone in a field, the cypresses of a
    // Tuscan road, spruces after a snowfall. Drawn some 64 times when a land is first shown and
    // then only close to the camera, so they may cost what they cost: 2 to 4 thousand triangles.

    // A skin over a grid of points (rows of equal length), lit smoothly: each corner's normal is
    // that of the skin round it. outward(r, c): a direction it must face. closed: a row runs in a
    // ring, its last point its first again.
    const skinInto = (out, P, uv, outward, closed) => {
        const base = out.positions.length / 3, R = P.length, W = P[0].length, less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        for (let r = 0; r < R; r++) for (let c = 0; c < W; c++) {
            const left = closed && c === 0 ? W - 2 : Math.max(0, c - 1), right = closed && c === W - 1 ? 1 : Math.min(W - 1, c + 1), o = outward(r, c);
            let n = cross3(less(P[r][right], P[r][left]), less(P[Math.min(R - 1, r + 1)][c], P[Math.max(0, r - 1)][c]));
            if (Math.hypot(...n) < 1e-9) n = o;
            if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = n.map(v => -v);
            out.positions.push(...P[r][c]); out.normals.push(...norm3(n)); out.uvs.push(...uv(r, c));
        }
        const at = i => [0, 1, 2].map(k => out.positions[i * 3 + k]), facing = i => [0, 1, 2].map(k => out.normals[i * 3 + k]);
        for (let r = 0; r + 1 < R; r++) for (let c = 0; c + 1 < W; c++) {
            const i = base + r * W + c;
            for (const [p, q, t] of [[i, i + 1, i + W], [i + 1, i + W + 1, i + W]]) {
                const f = cross3(less(at(q), at(p)), less(at(t), at(p))), n = [p, q, t].map(facing).reduce((x, y) => [x[0] + y[0], x[1] + y[1], x[2] + y[2]]);
                if (Math.hypot(...f) < 1e-9) continue;
                if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0) out.indices.push(p, q, t); else out.indices.push(p, t, q);
            }
        }
    };
    // A trunk or a limb in one piece (b1518): a skin round a smooth curve through the points,
    // its thickness given at each. It was a cylinder from joint to joint, and close to the camera
    // every joint gaped. foot: how far its roots spread over the ground (a share of its radius).
    // tile: the length of bark one picture covers; round: how often it goes round.
    EngineMesh.limb = (points, radii, sides = 8, per = 3, foot = 0, tile = 1.6, round = 1) => {
        const out = { positions: [], normals: [], uvs: [], indices: [] }, spine = [], thick = [], last = points.length - 1;
        const curve = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
        for (let k = 0; k < last; k++) for (let j = 0; j < per + (k === last - 1 ? 1 : 0); j++) {
            const q = [Math.max(0, k - 1), k, k + 1, Math.min(last, k + 2)], t = j / per;
            spine.push([0, 1, 2].map(i => curve(...q.map(n => points[n][i]), t)));
            thick.push(radii[k] + (radii[k + 1] - radii[k]) * t);
        }
        let side = null, way = 0; const ways = [], rows = spine.map((p, r) => {
            const next = spine[Math.min(spine.length - 1, r + 1)], prev = spine[Math.max(0, r - 1)], along = norm3(next.map((v, i) => v - prev[i]));
            if (r) way += Math.hypot(...p.map((v, i) => v - spine[r - 1][i]));
            ways.push(way);
            side = side || (Math.abs(along[0]) < .9 ? [1, 0, 0] : [0, 0, 1]);
            const off = side[0] * along[0] + side[1] * along[1] + side[2] * along[2];
            side = norm3(side.map((v, i) => v - along[i] * off));
            const other = cross3(along, side), low = foot ? Math.pow(Math.max(0, 1 - Math.max(0, p[1]) / .62), 2) * foot : 0;
            return Array.from({ length: sides + 1 }, (_, c) => {
                const a = (c % sides) / sides * 6.28318, root = 1 + low * (.75 + .45 * Math.cos(a * 4 + 1) + .3 * Math.cos(a * 3 + points[last][0] * 9));
                const x = Math.cos(a) * thick[r] * root, y = Math.sin(a) * thick[r] * root;
                return p.map((v, i) => v + side[i] * x + other[i] * y);
            });
        });
        skinInto(out, rows, (r, c) => [c / sides * round, ways[r] / tile], (r, c) => rows[r][c].map((v, i) => v - spine[r][i] + 1e-6), true);
        return out;
    };

    // A spray of leaves: a card with its middle raised, so that it has a body from every side. A
    // flat one is a floating dash when it is seen on edge.
    const sprayInto = (out, rand, at, outward, size, n, cell, spread) => {
        const face = norm3(outward.map((v, q) => v + (rand() - .5) * spread + (q === 1 ? .25 : 0)));
        const side = norm3(cross3(face, Math.abs(face[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), up = cross3(side, face);
        const spin = rand() * 6.283, s = size * (.85 + rand() * .4), base = out.positions.length / 3;
        for (let k = 0; k < 5; k++) {
            const a = spin + k * 1.5708, u = k < 4 ? Math.cos(a) * s * 1.414 : 0, v = k < 4 ? Math.sin(a) * s * 1.414 : 0, lift = k < 4 ? -.2 * s : .32 * s;
            const off = [0, 1, 2].map(i => side[i] * u + up[i] * v);
            out.positions.push(...at.map((c, i) => c + off[i] + face[i] * lift));
            out.normals.push(...norm3(n.map((c, i) => c + off[i] / s * .35)));
            out.uvs.push(...cellUv(cell, ...[[0, 0], [1, 0], [1, 1], [0, 1], [.5, .5]][k]));
        }
        // Each triangle faces the way its corners are lit: a building half raised shows a back face
        // as the inside of a wall.
        const P = out.positions, N = out.normals, less = (a, b) => [0, 1, 2].map(i => P[a * 3 + i] - P[b * 3 + i]);
        for (let k = 0; k < 4; k++) {
            const a = base + k, b = base + (k + 1) % 4, c = base + 4, f = cross3(less(b, a), less(c, a));
            const lit = [0, 1, 2].reduce((t, i) => t + f[i] * (N[a * 3 + i] + N[b * 3 + i] + N[c * 3 + i]), 0);
            if (lit >= 0) out.indices.push(a, b, c); else out.indices.push(a, c, b);
        }
    };

    // A crown of boughs: count of them over an ellipsoid (from its top down to `low`; flatter
    // beneath than above), each a flat heap of small sprays with its own light and shadow, the
    // whole a little uneven. Inside it is leaves too, in shade: from the grass one looks up into it.
    const boughsInto = (out, rand, centre, radii, o) => {
        const C = EngineMesh.LEAF_CELLS, squash = y => y < 0 ? .5 : 1;
        appendInto(out, intoCell(EngineMesh.sphere(1, 8, 5), C.fill, radii.map((v, q) => v * (q === 1 ? .26 : .42))), [centre[0], centre[1] + radii[1] * .16, centre[2]]);
        for (let k = 0; k < o.inner; k++) {
            const y = 1 - (k + .5) / o.inner * 2, ring = Math.sqrt(1 - y * y), th = k * 2.39996, dir = [ring * Math.cos(th), y, ring * Math.sin(th)];
            sprayInto(out, rand, centre.map((v, q) => v + dir[q] * radii[q] * .62 * (q === 1 ? squash(y) : 1)), dir, o.spray * 1.7, dir, C.shade, .7);
        }
        for (let k = 0; k < o.count; k++) {
            const y = 1 - (k + .5) / o.count * (1 - o.low), ring = Math.sqrt(Math.max(0, 1 - y * y)), th = k * 2.39996 + o.turn;
            const wave = 1 + .09 * Math.sin(th * 3 + o.turn * 2 + y * 4) + .06 * Math.sin(th * 5 - o.turn) + (rand() - .5) * o.uneven;
            const dir = norm3([ring * Math.cos(th), y, ring * Math.sin(th)]), R = o.size * (.75 + rand() * .55);
            const c = centre.map((v, q) => v + dir[q] * Math.max(.1, radii[q] - R * (q === 1 ? .45 : .7)) * wave * (q === 1 ? squash(y) : 1));
            for (let l = 0; l < o.sprays; l++) {
                const ly = 1 - (l + .5) / o.sprays * 1.8, lr = Math.sqrt(Math.max(0, 1 - ly * ly)), la = l * 2.39996 + k;
                const out_ = [lr * Math.cos(la), ly, lr * Math.sin(la)];
                if (out_[0] * dir[0] + out_[1] * dir[1] + out_[2] * dir[2] < -.45) continue;   // inside the crown: never seen
                const at = [c[0] + out_[0] * R, c[1] + out_[1] * R * .52, c[2] + out_[2] * R], n = norm3(out_.map((v, q) => v * .8 + dir[q] * .2));
                const deep = ly < o.dark || dir[1] < -.45 || Math.hypot(...at.map((v, q) => (v - centre[q]) / (radii[q] * (q === 1 ? squash(v - centre[q]) : 1)))) < o.deep;
                sprayInto(out, rand, at, norm3(out_.map((v, q) => v + dir[q] * .3)), o.spray, n, deep ? C.shade : C.lit, 1.1);
            }
        }
        return out;
    };
    // An oak: one broad dome on a short trunk, wider than it is high.
    EngineMesh.oakDome = (variant = 0) => boughsInto({ positions: [], normals: [], uvs: [], indices: [] }, cardRng(variant * 57 + 19),
        [.05 * (variant - 1.5), 3.0, 0], [2.18, 1.42 + variant * .05, 2.06], { count: 38, low: -.9, inner: 44, turn: variant * 1.3, size: .66, sprays: 26, spray: .27, dark: -.05, deep: .86, uneven: .3 });
    // An olive: low, broad and open, of smaller boughs.
    EngineMesh.oliveDome = (variant = 0) => {
        const out = { positions: [], normals: [], uvs: [], indices: [] }, rand = cardRng(variant * 41 + 7), lean = (variant - 1.5) * .12;
        [[lean - .85, 2.35, .3, 1.15], [lean + .9, 2.3, -.3, 1.1], [lean + .05, 2.75, .45, 1.2]].forEach(([x, y, z, r], j) =>
            boughsInto(out, rand, [x, y, z], [r, r * .66, r * .95], { count: 16, low: -.9, inner: 14, turn: variant + j * 2, size: .5, sprays: 18, spray: .21, dark: -.05, deep: .72, uneven: .2 }));
        return out;
    };
    // The ash beside the Viking temple: a higher, looser crown than the oak's.
    EngineMesh.ashCrown = () => boughsInto({ positions: [], normals: [], uvs: [], indices: [] }, cardRng(83),
        [-.25, 4.42, -.08], [1.54, .92, 1.42], { count: 22, low: -.8, inner: 12, turn: .7, size: .54, sprays: 12, spray: .3, dark: -.05, deep: .82, uneven: .34 });
    // ---- the bushes that stand for their photographs (build 1572) ----
    // asp67, 30 December 2026: the bushes "are currently still using the old tree mechanic": a
    // ball with leaves laid flat on it, a mossy stone beside the oak. A bush is now a few masses
    // grown into one another, each of small heaps of sprays as an oak's crown is, with shoots
    // standing out of it, so that its outline is leaves and not a dome. Unit size: about 1 from
    // its middle to its edge, its foot on the ground. wild: on open ground; under: low, at the
    // foot of a tree; berry: dense, the food's. Two shapes each, as the trees have.
    // masses: [x, y, z, half its width, height and depth].
    const BUSHES = {
        wild: { boughs: 8, sprays: 9, size: .25, spray: .17, shoots: 13, masses: [
            [[0, .5, 0, .62, .48, .56], [.5, .32, .2, .44, .33, .4], [-.46, .36, -.24, .42, .36, .42], [-.12, .26, .5, .4, .27, .36]],
            [[-.06, .62, 0, .5, .6, .5], [.44, .38, -.24, .42, .38, .4], [-.4, .33, .34, .44, .33, .4], [.24, .25, .5, .38, .26, .36]]] },
        under: { boughs: 8, sprays: 8, size: .25, spray: .19, shoots: 12, masses: [
            [[-.22, .27, 0, .58, .3, .54], [.44, .2, .16, .46, .24, .42]],
            [[0, .32, .12, .5, .34, .5], [.14, .2, -.46, .44, .22, .38], [-.5, .18, -.04, .38, .2, .38]]] },
        berry: { boughs: 9, sprays: 9, size: .24, spray: .15, shoots: 7, masses: [
            [[0, .48, 0, .62, .46, .6], [.5, .32, .27, .44, .34, .42], [-.28, .3, .52, .44, .32, .42], [-.34, .33, -.46, .44, .34, .42]],
            [[.04, .5, -.04, .58, .48, .6], [-.52, .33, .16, .44, .34, .44], [.32, .3, .5, .44, .32, .42], [.36, .35, -.44, .42, .36, .42]]] }
    };
    // A bush's heaps of leaves: where each lies, which way it faces, how large it is. The
    // leaves, the snow on them and the berries between them all go by these.
    const bushBoughs = (kind, variant) => {
        const B = BUSHES[kind], masses = B.masses[variant & 1], rand = cardRng(variant * 37 + kind.length * 11 + 5), out = [];
        const inside = (p, m) => Math.hypot((p[0] - m[0]) / m[3], (p[1] - m[1]) / m[4], (p[2] - m[2]) / m[5]);
        masses.forEach((m, j) => {
            const n = Math.round(B.boughs * (j ? 1 : 1.5));
            for (let k = 0; k < n; k++) {
                const y = 1 - (k + .4) / n * 1.62, ring = Math.sqrt(Math.max(0, 1 - y * y)), th = k * 2.39996 + j * 1.7 + variant;
                const dir = norm3([ring * Math.cos(th) / m[3], y / m[4], ring * Math.sin(th) / m[5]]), R = B.size * (.78 + rand() * .5), wave = .74 + rand() * .3;
                const c = [m[0] + ring * Math.cos(th) * m[3] * wave, Math.max(.1, m[1] + y * m[4] * wave), m[2] + ring * Math.sin(th) * m[5] * wave];
                if (masses.some((o, i) => i !== j && inside(c, o) < .6)) continue;      // grown into its neighbour: never seen
                out.push({ c, dir, R, m });
            }
        });
        return out;
    };
    EngineMesh.bush = (kind = 'wild', variant = 0, part = 'leaves') => {
        const C = EngineMesh.LEAF_CELLS, B = BUSHES[kind], masses = B.masses[variant & 1], boughs = bushBoughs(kind, variant), rand = cardRng(variant * 91 + kind.length * 5 + (part === 'snow' ? 3 : 1));
        const out = { positions: [], normals: [], uvs: [], indices: [] };
        if (part === 'snow') {
            // Snow on every heap that lies open to the sky: soft round lumps, a large one and a
            // small one beside it, no two alike, with the leaves showing between them.
            const lump = (at, wide, high, slope) => {
                const turn = rand() * 6.283, long = .8 + rand() * .45, rows = [0, .4, .7, .91, 1].map((t, r) => Array.from({ length: 12 }, (_, k) => {
                    const a = (k % 11) / 11 * 6.283, rim = 1 + .13 * Math.sin(a * 2 + turn) + .09 * Math.sin(a * 3 - turn * 2), u = Math.cos(a) * wide * long * rim * Math.max(.02, t), v = Math.sin(a) * wide / long * rim * Math.max(.02, t);
                    const x = u * Math.cos(turn) - v * Math.sin(turn), z = u * Math.sin(turn) + v * Math.cos(turn);
                    return [at[0] + x, at[1] + high * [1, .93, .7, .34, -.25][r] - (x * slope[0] + z * slope[2]) * .45, at[2] + z];
                }));
                skinInto(out, rows, () => [.5, .5], (r, k) => [rows[r][k][0] - at[0], high * .7, rows[r][k][2] - at[2]], true);
            };
            for (const b of boughs) {
                if (b.dir[1] < .5 || b.c[1] < b.m[1] + b.m[4] * .3) continue;
                const top = [b.c[0] + b.dir[0] * b.R * .2, b.c[1] + b.R * .45, b.c[2] + b.dir[2] * b.R * .2], a = rand() * 6.283, off = b.R * (.62 + rand() * .2);
                lump(top, b.R * (.66 + rand() * .2), b.R * (.36 + rand() * .12), b.dir);
                if (rand() < .8) lump([top[0] + Math.cos(a) * off, top[1] - b.R * .12 - (Math.cos(a) * b.dir[0] + Math.sin(a) * b.dir[2]) * off * .4, top[2] + Math.sin(a) * off], b.R * (.36 + rand() * .16), b.R * (.24 + rand() * .1), b.dir);
            }
            return out;
        }
        for (const m of masses) appendInto(out, intoCell(EngineMesh.sphere(1, 7, 4), C.fill, [m[3] * .6, m[4] * .6, m[5] * .6]), [m[0], m[1] * .92, m[2]]);
        for (const [k, b] of boughs.entries()) for (let l = 0; l < B.sprays; l++) {
            const ly = 1 - (l + .5) / B.sprays * 1.7, lr = Math.sqrt(Math.max(0, 1 - ly * ly)), la = l * 2.39996 + k, o = [lr * Math.cos(la), ly, lr * Math.sin(la)];
            if (o[0] * b.dir[0] + o[1] * b.dir[1] + o[2] * b.dir[2] < -.35) continue;   // inside the bush
            const at = [b.c[0] + o[0] * b.R, Math.max(.05, b.c[1] + o[1] * b.R * .66), b.c[2] + o[2] * b.R];
            sprayInto(out, rand, at, norm3(o.map((v, q) => v + b.dir[q] * .5)), B.spray, norm3(o.map((v, q) => v * .7 + b.dir[q] * .3)), ly < -.2 || at[1] < .13 ? C.shade : C.lit, 1.2);
        }
        // Its foot: leaves down to the ground all round, or it hovers where no grass grows.
        for (const [j, m] of masses.entries()) for (let k = 0; k < 9; k++) {
            const a = k * .698 + j, x = Math.cos(a), z = Math.sin(a), at = [m[0] + x * m[3] * .84, .06 + rand() * .05, m[2] + z * m[5] * .84];
            if (masses.some(o => o !== m && Math.hypot((at[0] - o[0]) / o[3], (at[2] - o[2]) / o[5]) < .7)) continue;
            sprayInto(out, rand, at, norm3([x, .5, z]), B.spray * .95, norm3([x, .45, z]), k % 3 ? C.shade : C.lit, .7);
        }
        // Shoots: a twig out of a heap, its sprays one on another from inside the leaves to its tip.
        for (let k = 0; k < B.shoots; k++) {
            const b = boughs[Math.floor((k * .618 + variant * .29) % 1 * boughs.length)];
            if (b.dir[1] < -.1) continue;
            const d = norm3([b.dir[0] + (rand() - .5) * .7, b.dir[1] * .6 + .55 + rand() * .3, b.dir[2] + (rand() - .5) * .7]), L = b.R * (1.05 + rand() * .45);
            const a = norm3(cross3(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), o = cross3(d, a);
            // Each leaning round the twig, not lying across it: plates across it came apart, seen from the side.
            for (const [i, [t, s]] of [[.6, .85], [.78, .75], [.95, .64], [1.1, .5]].entries()) {
                const w = i * 2.4 + k, face = norm3(a.map((v, q) => v * Math.cos(w) + o[q] * Math.sin(w) + d[q] * .5));
                sprayInto(out, rand, b.c.map((v, q) => v + d[q] * L * t), face, B.spray * s, d, C.lit, .4);
            }
        }
        return out;
    };
    // Where a berry bush's clusters hang: eight of its heaps, each as far from the others as can
    // be, on the side that is seen from above; low: under the snow. [{ at, dir }], in its unit size.
    EngineMesh.berrySites = (variant = 0, low = false, count = 8) => {
        const fit = bushBoughs('berry', variant).filter(b => b.dir[1] > (low ? -.05 : .12) && b.dir[1] < (low ? .55 : .97) && b.c[1] > .2), out = [];
        while (out.length < count && fit.length) {
            const far = b => out.length ? Math.min(...out.map(o => Math.hypot(...b.c.map((v, q) => v - o.c[q])))) : b.dir[1];
            const best = fit.reduce((a, b) => far(b) > far(a) ? b : a);
            fit.splice(fit.indexOf(best), 1); out.push(best);
        }
        return out.map(b => ({ at: b.c.map((v, q) => v + b.dir[q] * b.R * (q === 1 ? .7 : .92)), dir: b.dir }));
    };
    // A cypress: a flame, broadest at a third of its height and drawn to a point, of small
    // upright sprays packed in ridges.
    EngineMesh.cypressFlame = (variant = 0) => {
        const C = EngineMesh.LEAF_CELLS, rand = cardRng(variant * 13 + 3), H = 5.9 + variant * .3, W = .74 + (variant % 2) * .08, foot = .62;
        const reach = t => W * Math.pow(Math.max(0, t), .42) * Math.pow(Math.max(0, 1 - t), .8) * 1.72;
        const out = { positions: [], normals: [], uvs: [], indices: [] }, rows = [];
        for (let r = 0; r <= 9; r++) rows.push(Array.from({ length: 9 }, (_, c) => { const a = c / 8 * 6.283, R = reach(r / 9) * .78; return { p: [Math.cos(a) * R, foot + r / 9 * H * .97, Math.sin(a) * R], n: [Math.cos(a), .2, Math.sin(a)], uv: cellUv(C.fill, c / 8, r / 9) }; }));
        gridInto(out, rows);
        const sprays = 760;
        for (let k = 0; k < sprays; k++) {
            const t = Math.pow((k + .5) / sprays, .86) * .985, th = k * 2.39996, ridge = Math.sin(th * 5 + variant + t * 5) * .6 + Math.sin(th * 8 - t * 9) * .4;
            const R = reach(t) * (1 + ridge * .09 + (rand() - .5) * .1), dx = Math.cos(th), dz = Math.sin(th), long = (.3 + rand() * .16) * (.55 + .45 * Math.min(1, reach(t) / W * 1.3)), half = long * .36;
            const lean = .16 + rand() * .22, up = norm3([dx * lean, 1, dz * lean]), at = [dx * R, foot + t * H, dz * R], turn = (rand() - .5) * 1.1, sx = -dz * Math.cos(turn) + dx * Math.sin(turn), sz = dx * Math.cos(turn) + dz * Math.sin(turn);
            const n = norm3([dx + sx * ridge * .3 + (rand() - .5) * .5, .32 + (rand() - .5) * .3, dz + sz * ridge * .3 + (rand() - .5) * .5]);
            stripInto(out, ridge < -.45 ? C.shade : C.lit, [at.map((v, i) => v - up[i] * long * .4), at.map((v, i) => v + up[i] * long * .6)], [[sx * half, 0, sz * half], [sx * half, 0, sz * half]], () => n);
        }
        return out;
    };
    // A spruce under snow: whorls of branches up a straight trunk, each going out and hanging at
    // its tip, needles beneath, and on its back the snow in lumps, not one sheet.
    const spruceBranches = (variant, tall) => {
        const rand = cardRng(variant * 23 + (tall ? 5 : 1)), H = tall ? 6.4 + variant * .3 : 5.3 + variant * .36, W = tall ? 1.2 : 1.5, list = [], whorls = tall ? 19 : 16;
        for (let w = 0; w < whorls; w++) {
            const t = Math.pow(w / (whorls - 1), .92), y = .62 + t * (H - .95), n = Math.round(11 - t * 6), len = W * (Math.pow(1 - t, .82) * .95 + .07);
            for (let k = 0; k < n; k++) {
                const a = (k + (rand() - .5) * .5) / n * 6.283 + w * 1.13 + variant, L = len * (.8 + rand() * .36), d = [Math.cos(a), 0, Math.sin(a)], hang = L * (.30 + rand() * .22) * (1 - t * .4), y0 = y + (rand() - .5) * .16;
                const at = s => [d[0] * L * s, y0 + L * .10 * s - hang * s * s, d[2] * L * s];
                list.push({ a, d, L, at, t, rand: rand(), w });
            }
        }
        return { list, H, rand };
    };
    // Half the width of a branch's needles at s of its length, 0 to 1.
    const needleWidth = (b, s) => (.12 + b.L * .2) * (s < .55 ? .62 + s * .7 : 1 - Math.pow((s - .55) / .52, 2) * .82);
    EngineMesh.spruceNeedles = (variant = 0, tall = false) => {
        const C = EngineMesh.LEAF_CELLS, S = spruceBranches(variant, tall), out = { positions: [], normals: [], uvs: [], indices: [] }, rows = [];
        // The dark inside, a narrow one: what is seen between the branches is more branches.
        for (let r = 0; r <= 4; r++) rows.push(Array.from({ length: 8 }, (_, c) => { const a = c / 7 * 6.283, R = (tall ? .34 : .42) * Math.pow(1 - r / 4, .85); return { p: [Math.cos(a) * R, .75 + r / 4 * (S.H - 1.1), Math.sin(a) * R], n: [Math.cos(a), .1, Math.sin(a)], uv: cellUv(C.shade, .3 + c / 7 * .4, .45 + r / 40) }; }));
        gridInto(out, rows);
        // A branch's needles: a low roof along it, its ridge the branch.
        const roof = (cell, spine, half, side, pitch, d, up) => [-1, 1].forEach(hand => {
            for (let k = 0; k + 1 < spine.length; k++) {
                const P = [spine[k], spine[k + 1], spine[k + 1], spine[k]].map((p, q) => { const w = q < 2 ? 0 : half[q === 2 ? k + 1 : k]; return [p[0] + side[0] * w * hand, p[1] - w * pitch, p[2] + side[2] * w * hand]; });
                const ridge = norm3([d[0] * .5, up, d[2] * .5]), eave = norm3([d[0] * .5 + side[0] * hand * .8, up * .7, d[2] * .5 + side[2] * hand * .8]), u = n => n / (spine.length - 1);
                cardInto(out, P, [[u(k), .5], [u(k + 1), .5], [u(k + 1), .5 + hand * .5], [u(k), .5 + hand * .5]].map(([x, y]) => cellUv(cell, x, y)), [ridge, ridge, eave, eave]);
            }
        });
        for (const b of S.list) {
            const side = [-b.d[2], 0, b.d[0]], along = [.04, .4, .75, 1.07];
            roof(C.lit, along.map(b.at), along.map(s => needleWidth(b, s) * 1.18), side, .55, b.d, .8);
            // Twigs hanging beneath it.
            const hang = [.12, .6, 1].map(b.at), drop = [.75, 1, .5].map(v => v * (.1 + b.L * .16));
            for (let k = 0; k < 2; k++) cardInto(out, [hang[k], hang[k + 1], [hang[k + 1][0], hang[k + 1][1] - drop[k + 1], hang[k + 1][2]], [hang[k][0], hang[k][1] - drop[k], hang[k][2]]],
                [[k / 2, .52], [(k + 1) / 2, .52], [(k + 1) / 2, 1], [k / 2, 1]].map(([x, y]) => cellUv(C.shade, x, y)), Array(4).fill(norm3([b.d[0] + side[0] * .4, .1, b.d[2] + side[2] * .4])));
            // Behind and below it a shorter one in the shade, half way to its neighbour.
            const a = b.a + .3, d = [Math.cos(a), 0, Math.sin(a)], y = b.at(0)[1] - .17, L = b.L * .72;
            roof(C.shade, [.1, .55, 1].map(s => [d[0] * L * s, y - L * .3 * s * s, d[2] * L * s]), [.6, 1, .4].map(v => v * (.12 + b.L * .2)), [-d[2], 0, d[0]], .3, d, .4);
        }
        const tip = S.H - .75;
        for (let k = 0; k < 3; k++) { const a = k * 1.047, w = [Math.cos(a) * .16, 0, Math.sin(a) * .16]; stripInto(out, C.lit, [[0, tip, 0], [0, S.H + .08, 0]], [w, w.map(v => v * .35)], () => norm3([-w[2], .1, w[0]])); }
        return out;
    };
    // The snow on them: on each branch one soft back of it, draped over the ridge, broad and
    // narrow by turns and thin toward its ends; here and there it has slid off and green shows.
    EngineMesh.spruceSnow = (variant = 0, tall = false) => {
        const S = spruceBranches(variant, tall), rand = cardRng(variant * 71 + 11), out = { positions: [], normals: [], uvs: [], indices: [] };
        const drape = (from, to, at, d, width, high, pitch) => {
            const side = [-d[2], 0, d[0]], rows = [], N = 6;
            for (let r = 0; r <= N; r++) {
                const q = .5 - .5 * Math.cos(r / N * Math.PI), s = from + (to - from) * q, full = Math.pow(Math.sin(Math.PI * (.015 + q * .97)), .5), p = at(s), h = high * full * (r % 2 ? 1.2 : .8) * (.8 + rand() * .4), w = width(s) * full;
                const wl = w * (.55 + rand() * .75), wr = w * (.55 + rand() * .75);   // lumps, not a petal
                rows.push([-1, -.72, 0, .72, 1].map((c, k) => {
                    const off = c * (c < 0 ? wl : wr);
                    return [p[0] + side[0] * off, p[1] - Math.abs(off) * pitch + [-.03, .68 * h, h, .68 * h, -.03][k] + .02, p[2] + side[2] * off];
                }));
            }
            skinInto(out, rows, () => [.5, .5], () => [d[0] * .2, 1, d[2] * .2], false);
        };
        for (const b of S.list) {
            if (b.rand < .07) continue;
            const from = .14 + rand() * .16, high = (.04 + b.L * .035) * (.8 + b.rand * .5), split = b.L > .7 && rand() < .45 ? .5 + rand() * .12 : 0;
            const width = s => needleWidth(b, s) * (.5 + b.rand * .2);
            if (split) { drape(from, split, b.at, b.d, width, high, .5); drape(split - .02, (.86 + b.rand * .1), b.at, b.d, width, high, .5); }
            else drape(from, (.86 + b.rand * .1), b.at, b.d, width, high * 1.1, .5);
        }
        appendInto(out, { ...EngineMesh.sphere(1, 7, 4), positions: EngineMesh.sphere(1, 7, 4).positions.map((v, i) => v * [.075, .13, .075][i % 3]) }, [0, S.H - .16, 0]);
        return out;
    };

    // A broadleaf's crown in leaf cards: clumps spread over the canopy's outline (more on
    // top than beneath), five or six cards a clump, round the coarse canopy as its core.
    // fine: true the oak's (b1349: in masses, oakCrown); false a small crown (an acacia's pads,
    // a thorn's); 'olive' an olive's (b1356); 'shrub' a bush; 'young' a young tree's, lightest of
    // all (there are many); 'oakling' a young oak's (b1354). The olive's, the oakling's and the
    // bush's cards lie on their core, small and many (EngineMesh.LEAF_TUNE); the others stand
    // out past it. The olive's core is the lobed canopy, the others' a plain ball. Its size is
    // the caller's scale, as the canopy's is.
    EngineMesh.leafCrown = (variant = 0, fine = true) => {
        if (fine === true) return oakCrown(variant);
        const kind = fine === 'shrub' ? 2 : fine === 'young' ? 3 : fine === 'oakling' ? 4 : fine === 'olive' ? 5 : 1, rand = cardRng(variant * 31 + kind * 7);
        const lobed = kind === 1 || kind === 5, T = EngineMesh.LEAF_TUNE[fine];
        const out = intoCell(lobed ? EngineMesh.canopy(variant, false) : EngineMesh.sphere(1, 7, 5), EngineMesh.LEAF_CELLS.fill, [.74, .74, .74]);
        const clumps = T ? T.clumps : [0, 16, 9, 11][kind], per = T ? T.per : [0, 5, 5, 3][kind], size = T ? T.size : [0, .4, .46, .32][kind];
        for (let c = 0; c < clumps; c++) {
            const y = .98 - (c + .5) / clumps * 1.62, r = Math.sqrt(Math.max(0, 1 - y * y)), th = c * 2.39996 + variant + (rand() - .5) * .5;
            // A lying crown's clumps sit just out on its core (.74 of the outline): the oakling's
            // and the bush's on the ball, the olive's on the lobed canopy. The others' stand on
            // the lobed outline, a ball's too (the young acacia's).
            // A bush's and a desert pad's further in and flatter (b1518): on edge they stood out as loose leaves.
            const at = kind === 2 ? .74 : .8, centre = T && !lobed ? [r * Math.cos(th) * at, y * at, r * Math.sin(th) * at] : crownPoint(r * Math.cos(th), y, r * Math.sin(th), variant).map(v => v * at);
            const normal = p => { const o = norm3(p), l = norm3(p.map((w, i) => w - centre[i] * .7)); return norm3(o.map((v, i) => v * .55 + l[i] * .45)); };
            if (T) clumpInto(out, rand, centre, norm3(centre), size, per, normal, centre[1] < -.2, kind === 2 ? .45 : .7, 0, .5);
            else clumpInto(out, rand, centre, norm3(centre), size, per, normal, centre[1] < -.2, kind === 3 ? .6 : .8);
        }
        return out;
    };

    // A fir's branch level (b1351; asp67 on the branch cards of b1348-b1350: "the pine is a
    // nightmare"; on five big solid skirts "not at all close", with photos of snow-laden
    // spruces: many short levels up a narrow spire, each level split into drooping pads, a
    // pillow of snow on each pad and dark needles hanging beneath it). One level: pads round
    // the trunk, deep notches between them, each pad a little longer or shorter and hanging
    // at its tip; needles along the slope (the atlas's extra cell), the underside in the dark
    // fill, a dark spray hanging from each tip. rise: 0 the lowest level, 1 the top, whose
    // collar draws up into the leader. Unit size as pineBough's (the hem about radius 1, the
    // collar at y 0.5); its size is the caller's scale. firSnow lies on the same pads.
    const FIR_PADS = 6, FIR_SIDES = 3, FIR_T = [0, .6, 1];
    const firShape = (variant, young, rise) => {
        const rand = cardRng(variant * 23 + (young ? 3 : 7)), N = young ? 4 : FIR_PADS, M = young ? 2 : FIR_SIDES;
        const lobes = Array.from({ length: N }, (_, k) => ({ a: (k + (rand() - .5) * .6) / N * 6.283 + variant * 1.9, len: .72 + rand() * .4, droop: .55 + rand() * .9, snow: .65 + rand() * .7, cover: rand() }));
        const lift = .8 * Math.pow(rise, 4), fall = .3;
        // A point of the level at t (0 the collar, 1 the tip) and column c (M a pad).
        const at = (t, c) => {
            const k = Math.floor(c / M) % N, f = (c % M) / M, L0 = lobes[k], L1 = lobes[(k + 1) % N];
            const a = L0.a + f * ((((L1.a - L0.a) % 6.283) + 6.283) % 6.283 || 6.283 / N);
            const tip = Math.sqrt(.5 + .5 * Math.cos(f * 6.283)), w = (1 - Math.cos(f * Math.PI)) / 2, mix = q => L0[q] + (L1[q] - L0[q]) * w, len = mix('len'), droop = f < .5 ? L0.droop : L1.droop;
            const R = .05 + Math.pow(t, 1.15) * (.5 + .5 * tip) * len;
            const y = .5 + lift * Math.pow(1 - t, 3) - t * fall - t * t * .25 - t * t * t * .6 * tip * droop;   // a pad, hanging at its tip
            return { p: [Math.cos(a) * R, y, Math.sin(a) * R], a, tip, snow: mix('snow'), cover: mix('cover') };
        };
        return { N, M, cols: N * M, at, rand, spike: .3 * Math.pow(rise, 4) };
    };
    // A grid of corners (rows of {p, n, uv}) as triangles, each wound to face its normals.
    const gridInto = (out, rows) => {
        const base = out.positions.length / 3, W = rows[0].length;
        for (const row of rows) for (const v of row) { out.positions.push(...v.p); out.normals.push(...v.n); out.uvs.push(...v.uv); }
        for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < W; c++) {
            const q = [r * W + c, r * W + c + 1, (r + 1) * W + c + 1, (r + 1) * W + c], P = q.map(i => rows[Math.floor(i / W)][i % W]);
            for (const [a, b, d] of [[0, 1, 2], [0, 2, 3]]) {
                const f = cross3(P[b].p.map((v, i) => v - P[a].p[i]), P[d].p.map((v, i) => v - P[a].p[i]));
                const n = [0, 1, 2].map(i => P[a].n[i] + P[b].n[i] + P[d].n[i]);
                if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0) out.indices.push(base + q[a], base + q[b], base + q[d]);
                else out.indices.push(base + q[a], base + q[d], base + q[b]);
            }
        }
    };
    // The skirt's normal at (t, c): across the slope and the lobe, turned up and out, and
    // blended with the way out from the tier's middle, so a tier is lit as one body.
    const firNormal = (S, t, c) => {
        const e = .02, p = S.at(t, c).p, dt = S.at(Math.min(1, t + e), c).p.map((v, i) => v - S.at(Math.max(0, t - e), c).p[i]);
        const dc = S.at(t, c + .25).p.map((v, i) => v - S.at(t, c - .25 + S.cols).p[i]);
        let n = norm3(cross3(dc, dt)); if (n[0] * p[0] + n[1] * .5 + n[2] * p[2] < 0) n = n.map(v => -v);   // out and up (by y alone the steep leader flipped)
        const o = norm3([p[0], p[1] + .4, p[2]]);
        return norm3(n.map((v, i) => v * .6 + o[i] * .4));
    };
    EngineMesh.firTier = (variant = 0, young = false, rise = .5) => {
        const C = EngineMesh.LEAF_CELLS, S = firShape(variant, young, rise), out = { positions: [], normals: [], uvs: [], indices: [] };
        const T = young ? [0, .45, .8, 1] : FIR_T, cols = S.cols;
        // u mirrored lobe by lobe (the painting tiles), v down the slope.
        const u = c => { const x = (c / S.M) % 2; return x <= 1 ? x : 2 - x; };
        gridInto(out, T.map(t => Array.from({ length: cols + 1 }, (_, c) => ({ p: S.at(t, c).p, n: firNormal(S, t, c), uv: cellUv(C.extra, u(c), t) }))));
        // The underside, from the hem in to the trunk below the collar.
        const under = [1, 0].map(t => Array.from({ length: cols + 1 }, (_, c) => {
            const h = S.at(1, c).p, p = t ? h : [h[0] * .05, -.32, h[2] * .05];
            return { p, n: norm3([h[0] * .3, -1, h[2] * .3]), uv: cellUv(C.fill, u(c), t ? .9 : .1) };
        }));
        gridInto(out, under);
        // Dark, ragged needles hanging from under each pad, either side of its middle.
        for (let k = 0; k < S.N; k++) for (const side of [-.22, .22]) {
            const c = (k + side + S.N) % S.N * S.M, h = S.at(1, c), in0 = S.at(.8, c).p, d = norm3(h.p.map((v, i) => v - in0[i]));
            const spine = [in0, h.p.map((v, i) => v + d[i] * .06 + (i === 1 ? -.2 : 0))];
            const across = norm3([-Math.sin(h.a), 0, Math.cos(h.a)]).map(v => v * (young ? .15 : .12));
            stripInto(out, C.shade, spine, spine.map(() => across), () => firNormal(S, .95, c));
        }
        return out;
    };
    // The snow on a fir's level (b1351, asp67's "puffy" caps; his photos: a thick pillow on
    // every pad): a cap over the top of the pads nearly to their tips, deepest over the middle
    // of each pad and thin in the notches between, its edge rolled down onto the needles. On
    // the pads' tops only, so none is seen under the level above (the pads hide what lies
    // beneath them).
    EngineMesh.firSnow = (variant = 0, young = false, rise = .5) => {
        const S = firShape(variant, young, rise), out = { positions: [], normals: [], uvs: [], indices: [] }, per = young ? 3 : 4, cols = S.N * per, sc = c => c * S.M / per;   // rounder than the pads: four columns a pad
        const ph = variant * 1.7, reach = Array.from({ length: cols }, (_, c) => .5 + .3 * Math.sin(c * .9 + ph) + .2 * Math.sin(c * 2.3 + ph * 2));   // smooth, column to column (random ends twisted the cap)
        const lump = c => .5 + .5 * Math.sin(c * 1.05 + variant) * Math.cos(c * .37 + variant * 1.3);
        // [share of the cap's reach, lift, how far its normal turns out]: the rolled edge is lit
        // as the rounded side of a pillow.
        const ring = [[0, .05, 0], [.5, .17, 0], [.86, .15, .35], [1.04, .0, 1]];
        gridInto(out, ring.map(([f, lift, turn]) => Array.from({ length: cols + 1 }, (_, c) => {
            const cc = c % cols, end = Math.min(.96, .48 + (.38 + .12 * S.at(.5, sc(c)).cover) * S.at(.5, sc(c)).tip + .06 * reach[cc] + .04 * rise), t = S.spike + f * (end - S.spike);   // the leader stays green; the edge wavy but smooth (an edge that followed each tip made slivers)
            const at = S.at(Math.min(1, t), sc(c)), p = at.p, n = firNormal(S, Math.min(1, t), sc(c));
            const l = lift * (.4 + .6 * at.tip) * at.snow * (.85 + .4 * lump(cc) * Math.min(1, f * 1.6));   // each pad its own load of snow   // a pillow a pad; no lumps at the collar, where the columns crowd
            const o = norm3([p[0], 0, p[2]]), edge = norm3(n.map((v, i) => v * (1 - turn * .6) + o[i] * turn * .9 - (i === 1 ? turn * .25 : 0)));
            const up = norm3([p[0] * .5, 1, p[2] * .5]);   // lifted up and out, not along the pad's flank (that crossed neighbouring columns)
            return { p: p.map((v, i) => v + up[i] * l), n: edge, uv: [c / cols, f] };
        })));
        return out;
    };

    // A cypress's foliage in upright sprays round its flame (b1348): the spindle as the core,
    // and cards standing up its sides, the long way up as the sprays of a cypress grow. Built
    // at its size (w across, h high), so that the cards keep their shape.
    EngineMesh.cypressCrown = (variant = 0, w = .6, h = 2.9) => {
        const C = EngineMesh.LEAF_CELLS, rand = cardRng(variant * 13 + 3);
        const out = intoCell(EngineMesh.spindle(variant), C.fill, [w * .82, h, w * .82]);
        const cards = 230;   // b1350: twice as many, about half the size (asp67: "too coarse")
        for (let c = 0; c < cards; c++) {
            const y = -.9 + (c + .5) / cards * 1.82, ring = Math.sqrt(Math.max(0, 1 - y * y));
            const R = Math.pow(ring, .8) * (1.1 - .4 * y) * w * .94, th = c * 2.39996 + variant, dx = Math.cos(th), dz = Math.sin(th);
            const deep = c % 4 === 0, at = [dx * R * (deep ? .85 : 1), y * h, dz * R * (deep ? .85 : 1)];
            const long = (.44 + rand() * .16) * Math.min(1, .45 + ring), half = (.14 + rand() * .04) * Math.min(1, .45 + ring), lean = .25 + rand() * .2;
            const upd = norm3([dx * lean, 1, dz * lean]), side = [-dz * half, 0, dx * half];
            const spine = [at.map((v, i) => v - upd[i] * long * .5), at, at.map((v, i) => v + upd[i] * long * .5)];
            stripInto(out, deep ? C.shade : C.lit, spine, spine.map(() => side), () => norm3([dx, .35, dz]));
        }
        return out;
    };

    // A palm's frond (b1348; b1349 after asp67: "the palm leaves do not work"): a long midrib
    // that leaves the crown rising and arches over to hang, its leaflets down both sides and
    // falling away from it in a V, as a date palm's do (the atlas's extra cell, the midrib
    // along the middle of it). droop 0..2: the higher, the further over it arches. In the
    // frond's own frame: out along x, the V opening downward. b1350: the V folded steeper, so
    // that from above a frond is narrower and its leaflets hang; old: the yellowing frond in
    // the lower half of the cell (the green one is in the upper half).
    EngineMesh.palmFrond = (droop = 0, old = false) => {
        const C = EngineMesh.LEAF_CELLS, out = { positions: [], normals: [], uvs: [], indices: [] };
        const mid = (C.extra[1] + C.extra[3]) / 2, cell = old ? [C.extra[0], mid, C.extra[2], C.extra[3]] : [C.extra[0], C.extra[1], C.extra[2], mid];
        const n = 10, L = 3.5 - droop * .35, spine = [];
        let x = 0, y = 0, a = .3;
        for (let k = 0; k <= n; k++) { spine.push([x, y, 0]); a -= .15 + droop * .045; x += Math.cos(a) * L / n; y += Math.sin(a) * L / n; }
        const width = k => { const s = k / n; return .62 * Math.sin(Math.min(1, .15 + s * 1.05) * Math.PI) + .06; };
        for (const side of [-1, 1]) {
            const edge = spine.map((p, k) => [p[0], p[1] - width(k) * .82, p[2] + side * width(k) * .6]);
            const N = norm3([0, .8, side * .6]);
            for (let k = 0; k < n; k++) {
                const u0 = cell[0] + k / n * (cell[2] - cell[0]), u1 = cell[0] + (k + 1) / n * (cell[2] - cell[0]);
                const vm = (cell[1] + cell[3]) / 2, ve = side < 0 ? cell[1] : cell[3];
                cardInto(out, [spine[k], spine[k + 1], edge[k + 1], edge[k]], [[u0, vm], [u1, vm], [u1, ve], [u0, ve]], [N, N, N, N]);
            }
        }
        return out;
    };

    // Scalloped branch skirts give conifers an uneven silhouette.
    EngineMesh.pineBough = (variant = 0, segments = 18) => {
        const out=EngineMesh.cylinder(0,1,1,segments);
        for(let i=0;i<out.positions.length;i+=3){
            const x=out.positions[i],z=out.positions[i+2],radius=Math.hypot(x,z);
            if(radius<.01)continue;
            const a=Math.atan2(z,x),r=.88+.13*Math.cos(a*9)+.07*Math.sin(a*3+variant);
            out.positions[i]*=r;out.positions[i+2]*=r;
            out.positions[i+1]+=.11*Math.sin(a*5+variant)+.07*Math.cos(a*9);
        }
        return out;
    };

    // Seasonal resource trees: a few reusable variants, batched by material.
    // Styles: pine, tallpine and bare (winter); desert (an acacia), palm and thorn (desert);
    // cypress and olive (summer, beside the oak the renderer builds from a trunk, two
    // forks and one fine crown). Overhaul step A5: three kinds a land.
    // young (b1330): the young trees drawn round a tree, half its size or less, built lighter:
    // no twigs or a pine's side branches (under its boughs), coarse crowns, coarser boughs.
    const POSING = new Set(['oak', 'ash', 'olive', 'cypress', 'pine', 'tallpine']);   // the kinds with a crown of their own to stand for their photographs
    EngineMesh.seasonalTree = (style, variant = 0, material = 'bark', young = false, posing = false, far = false) => {
        const m=window.M3D,parts=[];
        const add=(kind,args,texture,position,scale=[1,1,1])=>{
            if(texture===material)parts.push({kind,args,m:m.multiply(m.translation(...position),m.scaling(...scale))});
        };
        // A part with a matrix of its own (a palm's fronds lean and droop).
        const put=(kind,args,texture,matrix)=>{ if(texture===material)parts.push({kind,args,m:matrix}); };
        const branch=(a,b,r0,r1)=>{
            if(material!=='bark'||(young&&r0<.06))return;
            const delta=b.map((v,i)=>v-a[i]),length=Math.hypot(...delta),up=delta.map(v=>v/length);
            const right=m.normalize(m.cross(Math.abs(up[1])>.99?[1,0,0]:[0,1,0],up));
            const forward=m.cross(right,up),mid=a.map((v,i)=>(v+b[i])/2);
            parts.push({kind:'cylinder',args:[r1,r0,length,6],m:[...right,0,...up,0,...forward,0,...mid,1]});
        };
        // A trunk or a limb in one piece (EngineMesh.limb).
        // far (b1521): the same wood for where a trunk is a few pixels wide: the same course and
        // thickness, a quarter of the triangles.
        const limb=(points,radii,sides,per,...how)=>{
            if(far&&sides<8&&points.length>4){points=points.filter((p,k)=>k!==1);radii=radii.filter((p,k)=>k!==1);}
            add('limb',[points,radii,far?(sides<8?4:6):sides,far?1:per,...how],'bark',[0,0,0]);
        };
        if(posing&&POSING.has(style)) {
            // The trunk alone, or the crown alone (see the crowns that stand for their photographs).
            if(style==='oak') {
                const x=.05*(variant-1.5),bow=.1*Math.cos(variant*2.1);
                limb([[0,-.12,0],[0,.08,0],[.01,.3,0],[bow*.6,.8,.03],[x+bow*.5,1.45,.05],[x,2.3,0],[x-.1,3.3,.1]],[.4,.4,.37,.32,.29,.2,.07],10,2,.85,1.7,2);
                for(let k=0;k<6;k++) {
                    const a=k*1.047+variant*.9+(k%2)*.25,h=1.2+(k%3)*.17,c=Math.cos(a),s=Math.sin(a),out=1.35+(k%2)*.25;
                    limb([[x+bow*.5,h-.3,.04],[x+c*.2,h,s*.2],[c*.62,h+.5,s*.6],[c*out*.8+s*.12,h+.95,s*out*.75-c*.12],[c*out,h+1.5,s*out*.95]],[.2,.19,.13,.085,.03],6,2,0,1.3);
                }
                add('oakDome',[variant],'foliage',[0,0,0]);
            } else if(style==='ash') {
                // A straight high trunk, its limbs rising steeply.
                limb([[0,-.12,0],[0,.08,0],[.01,.35,0],[-.03,1.3,.03],[.03,2.6,0],[-.05,3.7,-.03],[-.2,4.7,-.05]],[.34,.34,.31,.27,.23,.16,.05],8,2,.5,1.7,2);
                for(let k=0;k<5;k++) {
                    const a=k*1.257+.5,h=2.45+(k%3)*.22,c=Math.cos(a),s=Math.sin(a),out=1.0+(k%2)*.2;
                    limb([[.02,h-.35,0],[c*.17,h,s*.17],[c*.5-.05,h+.65,s*.48],[c*out-.15,h+1.5,s*out*.95]],[.17,.16,.11,.03],5,2,0,1.3);
                }
                add('ashCrown',[],'foliage',[0,0,0]);
            } else if(style==='olive') {
                const lean=(variant-1.5)*.12,twist=variant%2?1:-1;
                limb([[0,-.12,0],[0,.08,0],[.05*twist,.32,.03],[.1*twist,.72,-.05],[lean,1.12,.05]],[.3,.3,.27,.23,.21],10,2,.8,1.4,2);
                [[lean-.85,2.3,.3],[lean+.9,2.25,-.3],[lean+.05,2.65,.45]].forEach((tip,k)=>
                    limb([[.09*twist,.78,-.04],[lean+(tip[0]-lean)*.1,1.12,.05+tip[2]*.1],[lean+(tip[0]-lean)*.5+.08*twist,1.55,tip[2]*.45],tip],[.19,.18,.12,.05],6,2,0,1.2));
                add('oliveDome',[variant],'foliage',[0,0,0]);
            } else if(style==='cypress') {
                limb([[0,-.12,0],[0,.08,0],[.01,.35,0],[0,.8,0],[0,1.6,0]],[.17,.17,.15,.13,.1],8,1,.6,1.4);
                add('cypressFlame',[variant],'foliage',[0,0,0]);
            } else {
                const tall=style==='tallpine';
                limb([[0,-.12,0],[0,.08,0],[0,.35,0],[0,1.2,0],[0,tall?5.6:4.6,0]],[.23,.23,.2,.17,.03],7,1,.6,1.6);
                add('spruceNeedles',[variant,tall],'foliage',[0,0,0]);
                add('spruceSnow',[variant,tall],'snow',[0,0,0]);
            }
        } else if(style==='pine'||style==='tallpine') {
            // The tall pine: a fifth taller than the pine and a fifth slimmer, five skirts
            // instead of four. Its skirts sit almost square on the trunk: the sideways shift
            // that gives the broad pine its uneven outline made a slim tree look crooked
            // (the first version of this kind, a thin fir, did; asp67, 22 November).
            const tall=style==='tallpine',levels=young?(tall?5:4):(tall?11:9);
            const height=tall?6.2+variant*.32:5.1+variant*.38,width=tall?1.3+(variant%3)*.12:1.6+(variant%3)*.18;
            branch([0,0,0],[0,height*.79,0],tall?.27:.29,.045);
            // b1351: many short levels of pads up a narrow spire (asp67's snow-laden spruces), not
            // four or five big skirts. Each level a little offset (the broad pine's uneven outline;
            // the tall one stays nearly square on its trunk, asp67, 22 November).
            for(let level=0;level<levels;level++) {
                const rise=level/(levels-1),jag=.88+.24*((level*7+variant*3)%5)/4,y=1.25+rise*(height-1.85),r=width*(1.04-rise*.82)*(rise>.95?1:jag),h=(young?1.4:.82)-rise*.3;   // levels a little longer or shorter: a ragged outline
                const shift=tall?.25:1,ox=Math.sin(level*2+variant)*.1*shift,oz=Math.cos(level*2.7+variant)*.08*shift;
                add('firTier',[level+variant,young,rise],'foliage',[ox,y,oz],[r,h,r*.87]);      // a level of pads (b1351)
                add('firSnow',[level+variant,young,rise],'snow',[ox,y,oz],[r,h,r*.87]);         // its pillows of snow, on the same pads
            }
        } else if(style==='cypress') {
            // A short foot of trunk and one tall flame of foliage: the tallest tree of the summer land.
            branch([0,0,0],[0,1.2,0],.2,.13);
            add('cypressCrown',[variant,.6+(variant%2)*.07,2.9+variant*.2],'foliage',[0,3.3+variant*.2,0]);
        } else if(style==='olive') {
            // Low and broad: a thick leaning trunk, three limbs, a small crown on each.
            const lean=(variant-1.5)*.12,fork=[lean,1.15,.05];
            branch([0,0,0],fork,.34,.23);
            const limbs=[[lean-.85,2.25,.25],[lean+.9,2.2,-.3],[lean+.05,2.5,.7]];
            limbs.forEach((tip,j)=>{
                branch(fork,tip,.21-j*.02,.09);
                add('leafCrown',[(variant+j)%4,'olive'],'foliage',[tip[0]*1.06,tip[1]+.2,tip[2]*1.06],[1.42-j*.07,.74,1.28]);   // a little lower: the cards stand out past the crown
            });
        } else if(style==='palm') {
            // A bent trunk (one piece since b1518), a heart, and sixteen fronds that rise and then hang.
            const bend=.18+variant*.05,top=[bend*2.6,4.3+variant*.3,.1];
            limb([[0,-.1,0],[bend*.02,.3,0],[bend*.5,1.4,0],[bend*1.5,2.9,.05],top],[.27,.21,.18,.15,.13],8,2,.25,1.5);
            add('sphere',[1,6,4],'bark',top,[.26,.22,.26]);
            // Twelve fronds (b1349): the young ones high and upright in the middle, the old ones
            // low and hanging.
            for(let j=0;j<16;j++) {   // b1350: 16, a few of the lowest yellowing
                const a=j*2.399+variant*.4,age=j%3;
                const root=m.multiply(m.translation(...top),m.multiply(m.rotationY(-a),m.rotationZ(.55-age*.28)));
                put('palmFrond',[age,age===2&&(j+variant)%4<2],'foliage',root);
            }
        } else if(style==='thorn') {
            // A thorn bush grown to a small tree: three thin stems under two flat pads of leaves.
            for(let j=0;j<3;j++) {
                const a=j*2.094+variant;
                limb([[Math.cos(a)*.1,-.05,Math.sin(a)*.1],[Math.cos(a+.3)*.26,.6,Math.sin(a+.3)*.26],[Math.cos(a)*.7,1.84+j*.06,Math.sin(a)*.7]],[.095,.07,.035],6,2,.3,1.1);
            }
            add('leafCrown',[variant,false],'foliage',[0,1.9,0],[1.5,.3,1.3]);
            add('leafCrown',[(variant+1)%4,false],'foliage',[.5,2.08,.3],[.9,.22,.8]);
        } else {
            const desert=style==='desert',lean=(variant-1.5)*.09;
            // Trunk and boughs each in one piece (b1518), every bough grown out of the trunk's inside.
            limb([[0,-.12,0],[0,.1,0],[lean*.2+.03,.7,.03],[lean,2.3,0],[lean*.8,3.85,.1]],[.24,.24,.2,.14,.02],8,2,.7,1.6);
            for(let j=0;j<5;j++) {
                const a=j*2.399+variant*.7,y=1.5+j*.29;
                const reach=(desert?1.8:1.35)+(j%2)*.3;
                const joint=[Math.cos(a)*reach*.65,y+.85,Math.sin(a)*reach*.65];
                const tip=[Math.cos(a)*reach,y+(desert?1.25:1.7),Math.sin(a)*reach];
                limb([[lean*y/2.4,y-.25,0],[Math.cos(a)*reach*.2,y+.22,Math.sin(a)*reach*.2],joint,tip],[.11,.095,.055,.01],young?4:6,young?1:2,0,1.2);
                if(!young) {
                    const split=[joint[0]+Math.cos(a+.8)*.65,joint[1]+.75,joint[2]+Math.sin(a+.8)*.65],mid=joint.map((v,i)=>v*.97+tip[i]*.03);
                    limb([mid,[joint[0]+Math.cos(a+.5)*.3,joint[1]+.42,joint[2]+Math.sin(a+.5)*.3],split],[.04,.028,.006],4,1,0,1);
                }
                if(desert && (j+variant)%3!==0)add('leafCrown',[(j+variant)%4,young?'young':false],'foliage',tip,[.64,.27,.55]);
            }
        }
        return EngineMesh.mergeParts(parts);
    };

    // Hip-point pyramid roof over a w×d rectangle: eaves at y=0, apex at (0,h,0).
    // Four sloped faces with per-face normals; a downward base quad closes it.
    EngineMesh.pyramid = (w, d, h) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const x = w / 2, z = d / 2;
        const corners = [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]]; // CCW from above
        const apex = [0, h, 0];
        const face = (a, b) => {
            // outward normal from cross(b−apex, a−apex)
            const u = [b[0] - apex[0], b[1] - apex[1], b[2] - apex[2]];
            const v = [a[0] - apex[0], a[1] - apex[1], a[2] - apex[2]];
            let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            const base = positions.length / 3;
            [[apex, [0.5, 0]], [b, [1, 1]], [a, [0, 1]]].forEach(([p, uv]) => {
                positions.push(p[0], p[1], p[2]);
                normals.push(nx, ny, nz);
                uvs.push(uv[0], uv[1]);
            });
            indices.push(base, base + 1, base + 2);
        };
        for (let i = 0; i < 4; i++) face(corners[i], corners[(i + 1) % 4]);
        // base (faces down)
        const b0 = positions.length / 3;
        const buv = [[0, 0], [1, 0], [1, 1], [0, 1]];
        corners.forEach((p, i) => {
            positions.push(p[0], p[1], p[2]);
            normals.push(0, -1, 0);
            uvs.push(buv[i][0], buv[i][1]);
        });
        indices.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
        return { positions, normals, uvs, indices };
    };

    // Faceted masonry. Reference normals choose the outside for the two
    // mirrored faces of an opening and both rims of a circular course.
    function architecturalMesh(build) {
        const positions=[], normals=[], uvs=[], indices=[];
        function quad(a,b,c,d,ref) {
            const u=b.map((v,k)=>v-a[k]), v=d.map((x,k)=>x-a[k]);
            const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
            const flip=n[0]*ref[0]+n[1]*ref[1]+n[2]*ref[2]<0;
            const length=Math.hypot(...n)*(flip?-1:1);
            const i=positions.length/3;
            for (const point of flip?[a,d,c,b]:[a,b,c,d]) {
                positions.push(...point);
                normals.push(n[0]/length,n[1]/length,n[2]/length);
            }
            uvs.push(0,1,1,1,1,0,0,0);
            indices.push(i,i+1,i+2,i,i+2,i+3);
        }
        build(quad);
        return {positions,normals,uvs,indices};
    }

    // Faceted strips for small props. A station is [height, depth, half width,
    // half depth]. Share the silhouette across zoom levels, dropping intermediate
    // stations before building the compact meshes. No per-frame tessellation.
    EngineMesh.propStrip = (stations, diamond=false) => architecturalMesh(quad=>{
        let prev;
        for (const [y,z,w,d] of stations) {
            const row=diamond ? [[0,y,z-d],[w,y,z],[0,y,z+d],[-w,y,z]]
                : [[-w,y,z-d],[w,y,z-d],[w,y,z+d],[-w,y,z+d]];
            if (!prev) quad(...row,[0,-1,0]);
            else for (let i=0;i<4;i++) {
                const j=(i+1)%4;
                quad(prev[i],prev[j],row[j],row[i],[row[i][0]+row[j][0],0,row[i][2]+row[j][2]-2*z]);
            }
            prev=row;
        }
        quad(...prev,[0,1,0]);
    });

    // What is shot or thrown (build 1539), its nose along +z, a unit and a quarter long. kind: 'arrow',
    // 'bolt' (a crossbow's: short and thick, two vanes) or 'axe' (thrown). It wears TexGen.fletching:
    // wood on the left half, feathers upper right, steel lower right.
    EngineMesh.shot = (kind='arrow') => {
        const positions=[], normals=[], uvs=[], indices=[];
        const WOOD=[.03,.44,.03,.97], FEATHER=[.53,.97,.03,.47], STEEL=[.53,.97,.53,.97];
        // A quad a-b-c-d in one part of the picture: a at its corner, b along its length.
        const quad=(cell,a,b,c,d,out,both)=>{
            const u=b.map((v,k)=>v-a[k]), v=d.map((x,k)=>x-a[k]);
            let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]; const l=Math.hypot(...n)||1;
            n=n.map(x=>x/l); const flip=out && n[0]*out[0]+n[1]*out[1]+n[2]*out[2]<0;
            for(const side of both?[false,true]:[flip]) {
                const i=positions.length/3, C=[[a,0,0],[b,0,1],[c,1,1],[d,1,0]];
                for(const [p,s,t] of side?C.reverse():C) { positions.push(...p); normals.push(...n.map(x=>side?-x:x)); uvs.push(cell[0]+(cell[1]-cell[0])*s,cell[2]+(cell[3]-cell[2])*t); }
                indices.push(i,i+1,i+2,i,i+2,i+3);
            }
        };
        // A rod of n sides through [z, radius] stations.
        const rod=(cell,S,n=6)=>{ for(let k=1;k<S.length;k++) for(let i=0;i<n;i++) {
            const at=(j,[z,r])=>{ const a=2*Math.PI*j/n; return [r*Math.sin(a),r*Math.cos(a),z]; }, m=2*Math.PI*(i+.5)/n;
            quad(cell,at(i,S[k-1]),at(i,S[k]),at(i+1,S[k]),at(i+1,S[k-1]),[Math.sin(m),Math.cos(m),0]);
        } };
        // A flat blade, ground to an edge: its outline [x, z] on one side of the middle line, th thick there.
        const blade=(P,th)=>{ for(let k=1;k<P.length;k++) for(const s of [-1,1]) for(const u of [-1,1])
            quad(STEEL,[0,u*th*(P[k-1][0]>0?1:.2),P[k-1][1]],[0,u*th*(P[k][0]>0?1:.2),P[k][1]],[s*P[k][0],0,P[k][1]],[s*P[k-1][0],0,P[k-1][1]],[s*.2,u,0]); };
        if(kind==='axe') {
            // Haft along x, so that it tumbles head over haft round its middle; the edge looks forward.
            const w=.035;
            for(const [y,z] of [[1,0],[-1,0],[0,1],[0,-1]]) { const p=z?[0,w,0]:[0,0,w];
                quad(WOOD,[-.5,y*w-p[1],z*w-p[2]],[.42,y*w-p[1],z*w-p[2]],[.42,y*w+p[1],z*w+p[2]],[-.5,y*w+p[1],z*w+p[2]],[0,y,z]); }
            const E=[[.12,.34],[.20,.40],[.34,.42],[.48,.38],[.55,.30]], B=[[.23,-.09],[.25,-.09],[.31,-.09],[.37,-.09],[.40,-.09]];
            for(let k=1;k<E.length;k++) for(const u of [-1,1]) quad(STEEL,[B[k-1][0],u*.05,B[k-1][1]],[B[k][0],u*.05,B[k][1]],[E[k][0],0,E[k][1]],[E[k-1][0],0,E[k-1][1]],[0,u,0]);
            for(const u of [-1,1]) quad(STEEL,[u>0?.40:.23,-.05,-.09],[u>0?.40:.23,.05,-.09],[u>0?.55:.12,0,u>0?.30:.34],[u>0?.55:.12,0,u>0?.30:.34],[u,0,0]);
            quad(STEEL,[.23,-.05,-.09],[.40,-.05,-.09],[.40,.05,-.09],[.23,.05,-.09],[0,0,-1]);
            return {positions,normals,uvs,indices};
        }
        const bolt=kind==='bolt', back=bolt?-.36:-.62, neck=bolt?.26:.40, tip=bolt?.48:.66, r=bolt?.038:.030;
        rod(WOOD,[[back,0],[back,r*1.25],[back+.05,r*1.25],[back+.07,r],[neck,r]]);
        rod(STEEL,[[neck-.05,r*1.05],[neck-.04,r*1.45],[neck+.05,r*1.1]]);
        blade(bolt?[[0,tip],[.052,tip-.10],[.052,neck]]:[[0,tip],[.052,tip-.09],[.090,neck+.02],[.085,neck-.02],[.02,neck+.05]],r*1.25);
        const from=back+.07, long=bolt?.24:.34, high=bolt?.10:.125, n=bolt?2:3;
        for(let i=0;i<n;i++) { const a=2*Math.PI*i/n+(bolt?Math.PI/2:0), o=[Math.sin(a),Math.cos(a)], p=(h,z)=>[o[0]*h,o[1]*h,z];
            quad(FEATHER,p(r*.8,from),p(r*.8,from+long),p(high*.62,from+long*.66),p(high,from-.05),null,true); }
        return {positions,normals,uvs,indices};
    };

    // One bay, floor at y=0. The jambs taper in plan so adjacent bays
    // meet on a radial plane. The curved soffit is visible from below.
    EngineMesh.arcade = (width,h,depth,r,spring,backWidth=width) => architecturalMesh(quad=>{
        const z=depth/2;
        for (const side of [-1,1]) {
            const x=side*r, front=side*width/2, back=side*backWidth/2;
            for (const s of [-1,1]) {
                const end=s>0?front:back;
                quad([x,0,s*z],[end,0,s*z],[end,h,s*z],[x,h,s*z],[0,0,s]);
            }
            quad([x,0,z],[x,0,-z],[x,spring,-z],[x,spring,z],[-side,0,0]);
            // Tapered bays join in a closed ring. Only freestanding bays need end faces.
            if(backWidth===width)quad([front,0,z],[back,0,-z],[back,h,-z],[front,h,z],[side,0,0]);
            for(const y of [0,h]) quad([x,y,z],[front,y,z],[back,y,-z],[x,y,-z],[0,y?1:-1,0]);
        }
        const arc=i=>[r*Math.cos(i*Math.PI/6),spring+r*Math.sin(i*Math.PI/6)];
        for(let i=0;i<6;i++) {
            const [x,y]=arc(i), [u,v]=arc(i+1);
            for(const s of [-1,1]) quad([x,y,s*z],[u,v,s*z],[u,h,s*z],[x,h,s*z],[0,0,s]);
            quad([x,y,z],[u,v,z],[u,v,-z],[x,y,-z],[0,-1,0]);
        }
        quad([-r,h,z],[r,h,z],[r,h,-z],[-r,h,-z],[0,1,0]);
    });

    // A continuous course avoids the overlapping top faces of a ring of boxes.
    // A partial sweep with a raised outer edge also makes a taut awning.
    EngineMesh.ringCourse = (outer,inner,h,n,count=n,rise=0) => architecturalMesh(quad=>{
        const at=(i,r,y)=>[Math.sin(i*2*Math.PI/n)*r,y,Math.cos(i*2*Math.PI/n)*r];
        for(let i=0;i<count;i++) {
            for(const y of [0,h]) quad(at(i,outer,y+rise),at(i+1,outer,y+rise),
                at(i+1,inner,y),at(i,inner,y),[0,y?1:-1,0]);
            for(const r of [outer,inner]) {
                const y=r===outer?rise:0;
                quad(at(i,r,y),at(i+1,r,y),at(i+1,r,y+h),at(i,r,y+h),at(i+.5,r===outer?1:-1,0));
            }
        }
        if(count<n) for(const i of [0,count]) quad(at(i,outer,rise),at(i,inner,0),
            at(i,inner,h),at(i,outer,h+rise),at(i+n/4,i?1:-1,0));
    });

    // A crooked, faceted tongue of fire. Each ring shifts sideways so the
    // silhouette bends at both the shoulder and the tip.
    EngineMesh.flame = (radius,h,bend) => architecturalMesh(quad=>{
        const profile=[[0,.68,0],[.24,1,.10],[.55,.59,-.13],[.78,.30,.15],[1,.018,bend]];
        const at=([y,r,x],a)=>[radius*(x+r*Math.cos(a)),y*h,radius*r*Math.sin(a)];
        for(let i=0;i<6;i++) {
            const a=i*Math.PI/3,b=(i+1)*Math.PI/3;
            const outward=[Math.cos((a+b)/2),0,Math.sin((a+b)/2)];
            for(let j=1;j<profile.length;j++){
                const lo=profile[j-1],hi=profile[j];
                quad(at(lo,a),at(lo,b),at(hi,b),at(hi,a),outward);
            }
        }
    });

    // Gabled roof prism: ridge along the X axis at height h, eaves at y=0 over a
    // w×d rectangle. Two sloped quads, two triangular gables, downward base.
    EngineMesh.prism = (w, d, h) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const x = w / 2, z = d / 2;
        const quad = (a, b, c, dd, n, reps) => {
            const base = positions.length / 3;
            const uvq = [[0, 1], [reps || 1, 1], [reps || 1, 0], [0, 0]];
            [a, b, c, dd].forEach((p, i) => {
                positions.push(p[0], p[1], p[2]);
                normals.push(n[0], n[1], n[2]);
                uvs.push(uvq[i][0], uvq[i][1]);
            });
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        const nl = Math.hypot(h, z);
        // front slope (+Z): eave edge → ridge, CCW from outside
        quad([-x, 0, z], [x, 0, z], [x, h, 0], [-x, h, 0], [0, z / nl, h / nl]);
        // back slope (−Z)
        quad([x, 0, -z], [-x, 0, -z], [-x, h, 0], [x, h, 0], [0, z / nl, -h / nl]);
        // gable triangles (±X)
        const tri = (a, b, c, n) => {
            const base = positions.length / 3;
            const uvt = [[0, 1], [1, 1], [0.5, 0]];
            [a, b, c].forEach((p, i) => {
                positions.push(p[0], p[1], p[2]);
                normals.push(n[0], n[1], n[2]);
                uvs.push(uvt[i][0], uvt[i][1]);
            });
            indices.push(base, base + 1, base + 2);
        };
        tri([x, 0, z], [x, 0, -z], [x, h, 0], [1, 0, 0]);
        tri([-x, 0, -z], [-x, 0, z], [-x, h, 0], [-1, 0, 0]);
        // base (faces down)
        quad([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [0, -1, 0]);
        return { positions, normals, uvs, indices };
    };

    // A roof round an open square (b1346, the Roman atrium, asp67: the four gabled wings'
    // "roof joints ... look crooked"): an outer and an inner eave, both at y=0, squares
    // outer and inner across, and a ridge square midway between them at height h. Each
    // side is two sloped trapezoids, one falling outward and one into the yard, mitred
    // at the corners so neighbouring sides meet on one diagonal line; the underside
    // closes it.
    EngineMesh.ringRoof = (outer, inner, h) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const O = outer / 2, I = inner / 2, R = (O + I) / 2;
        const quad = (pts) => {
            const [a, b, , d] = pts;
            const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
            let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
            const nl = Math.hypot(nx, ny, nz) || 1;
            const base = positions.length / 3, uvq = [[0, 1], [1, 1], [1, 0], [0, 0]];
            pts.forEach((p, i) => { positions.push(p[0], p[1], p[2]); normals.push(nx / nl, ny / nl, nz / nl); uvs.push(uvq[i][0], uvq[i][1]); });
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        // The front side (+Z), turned a quarter at a time: (x, z) -> (z, -x).
        const turn = (k, [x, y, z]) => { for (let i = 0; i < k; i++) [x, z] = [z, -x]; return [x, y, z]; };
        for (let k = 0; k < 4; k++) {
            const q = pts => quad(pts.map(p => turn(k, p)));
            q([[-O, 0, O], [O, 0, O], [R, h, R], [-R, h, R]]);        // falling outward
            q([[I, 0, I], [-I, 0, I], [-R, h, R], [R, h, R]]);        // falling into the yard
            q([[-I, 0, I], [I, 0, I], [O, 0, O], [-O, 0, O]]);             // underneath
        }
        return { positions, normals, uvs, indices };
    };

    // Rectangular frustum (tapered box): bottom wB×dB at y=0, top wT×dT at y=h.
    // Ziggurat tiers, tapering towers, plinths.
    EngineMesh.frustum = (wB, dB, wT, dT, h) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const bx = wB / 2, bz = dB / 2, tx = wT / 2, tz = dT / 2;
        // True CCW seen from above (+Y): walls built along B[i]→B[i+1] then face
        // OUTWARD (the first draft traversed clockwise — self-consistent normals,
        // but every wall pointed inward).
        const B = [[-bx, 0, -bz], [-bx, 0, bz], [bx, 0, bz], [bx, 0, -bz]];
        const T = [[-tx, h, -tz], [-tx, h, tz], [tx, h, tz], [tx, h, -tz]];
        const side = (b0, b1, t1, t0) => {
            // outward normal from the quad's edges
            const u = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]];
            const v = [t0[0] - b0[0], t0[1] - b0[1], t0[2] - b0[2]];
            let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            const base = positions.length / 3;
            const uvq = [[0, 1], [1, 1], [1, 0], [0, 0]];
            [b0, b1, t1, t0].forEach((p, i) => {
                positions.push(p[0], p[1], p[2]);
                normals.push(nx, ny, nz);
                uvs.push(uvq[i][0], uvq[i][1]);
            });
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        // walls: bottom edge i→i+1 runs CCW seen from above = CCW from outside
        for (let i = 0; i < 4; i++) {
            side(B[i], B[(i + 1) % 4], T[(i + 1) % 4], T[i]);
        }
        // top (up) and bottom (down)
        const capQuad = (pts, n) => {
            const base = positions.length / 3;
            const uvq = [[0, 0], [1, 0], [1, 1], [0, 1]];
            pts.forEach((p, i) => {
                positions.push(p[0], p[1], p[2]);
                normals.push(n[0], n[1], n[2]);
                uvs.push(uvq[i][0], uvq[i][1]);
            });
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        capQuad(T, [0, 1, 0]);                           // CCW from above → faces up
        capQuad([B[3], B[2], B[1], B[0]], [0, -1, 0]);   // reversed → faces down
        return { positions, normals, uvs, indices };
    };

    // Flat disc on y=0 facing up — blob shadows, floor decals. UVs map the
    // enclosing square so radial textures land centred.
    EngineMesh.disc = (r, segments) => {
        const positions = [0, 0, 0], normals = [0, 1, 0], uvs = [0.5, 0.5], indices = [];
        for (let i = 0; i <= segments; i++) {
            const t = (i / segments) * Math.PI * 2;
            const c = Math.cos(t), s = Math.sin(t);
            positions.push(c * r, 0, s * r);
            normals.push(0, 1, 0);
            uvs.push(0.5 + c * 0.5, 0.5 + s * 0.5);
        }
        for (let i = 0; i < segments; i++) {
            indices.push(0, i + 2, i + 1); // CCW seen from +Y
        }
        return { positions, normals, uvs, indices };
    };

    // Crisp hairline ring on y=0 facing up (dashed when gap > 0) — tactical range perimeters
    // and subtle thinking-pulse halos without scaling up blurry textures into wide bands.
    EngineMesh.thinRing = (innerR = 0.988, outerR = 1.0, segments = 64, dashed = false) => {
        const positions = [], normals = [], uvs = [], indices = [];
        const step = (Math.PI * 2) / segments;
        for (let i = 0; i < segments; i++) {
            if (dashed && (i & 1)) continue;
            const a0 = i * step, a1 = (i + (dashed ? 0.62 : 1)) * step;
            const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
            const base = positions.length / 3;
            positions.push(
                c0 * innerR, 0, s0 * innerR,
                c0 * outerR, 0, s0 * outerR,
                c1 * outerR, 0, s1 * outerR,
                c1 * innerR, 0, s1 * innerR
            );
            for (let k = 0; k < 4; k++) { normals.push(0, 1, 0); uvs.push(0.5, 0.5); }
            indices.push(base, base + 2, base + 1, base, base + 3, base + 2); // CCW seen from +Y
        }
        return { positions, normals, uvs, indices };
    };

    // Single quad centred at the origin facing +Z — health bars and other
    // billboarded rectangles (pair with M3D.billboard so it faces the camera).
    // repU tiles the texture along the width (shoreline foam strips).
    // Shared front/back fabric surface, with enough vertices for a smooth fold.
    EngineMesh.flag = (w,h,segments=12) => {
        const positions=[],normals=[],uvs=[],indices=[];
        for(const side of [1,-1]){
            const base=positions.length/3;
            for(let i=0;i<=segments;i++)for(const y of [-h/2,h/2]){
                positions.push(w*(i/segments-.5),y,side*.002);
                normals.push(0,0,side);uvs.push(i/segments,y<0?1:0);
            }
            for(let i=0;i<segments;i++){
                const a=base+i*2;
                indices.push(...(side===1?[a,a+2,a+1,a+2,a+3,a+1]:[a,a+1,a+2,a+2,a+1,a+3]));
            }
        }
        return {positions,normals,uvs,indices};
    };
    EngineMesh.quad = (w, h, repU = 1) => {
        const x = w / 2, y = h / 2;
        return {
            positions: [-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0],
            normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
            uvs: [0, 1, repU, 1, repU, 0, 0, 0],
            indices: [0, 1, 2, 0, 2, 3] // CCW seen from +Z
        };
    };

    // Winding audit: every triangle's geometric normal (cross product) must
    // agree with its averaged vertex normals — the precondition for enabling
    // back-face culling. Returns the number of disagreeing triangles.
    EngineMesh.auditWinding = (mesh) => {
        let bad = 0;
        const p = mesh.positions, n = mesh.normals, idx = mesh.indices;
        for (let i = 0; i < idx.length; i += 3) {
            const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
            const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
            const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
            const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
            const nx = n[a] + n[b] + n[c], ny = n[a + 1] + n[b + 1] + n[c + 1], nz = n[a + 2] + n[b + 2] + n[c + 2];
            if (cx * nx + cy * ny + cz * nz < 0) bad++;
        }
        return bad;
    };

    // A field's crop in one mesh (b1006): plants of two-sided blades, the way the
    // ground clutter draws grass, standing on a 7x7 field. `layout` 'scatter' is the
    // bronze-age field -- clumps with bare soil between them; 'rows' the iron-age one,
    // evenly filled. `crop` 'rice' grows slender upright blades; 'wheat' taller stalks
    // with a thicker ear at the tip. V runs 0 at the base to 1 at the tip, so the crop
    // texture paints the stalk dark and the tip light. Seeded: every field of one look
    // shares one buffer.
    EngineMesh.crops = (layout = 'rows', crop = 'wheat', seed = 7) => {
        let st = (seed * 2654435761) >>> 0;
        const rnd = () => ((st = (Math.imul(st, 1664525) + 1013904223) >>> 0) / 4294967296);
        const out = { positions: [], normals: [], uvs: [], indices: [] };
        const rice = crop === 'rice', H = rice ? 0.62 : 0.85, R = 3.05;
        // A blade or leaf ends in one point. Emit the second triangle only
        // for a four-cornered panel, including for the back face.
        const panel = (pts, vs, undersideFirst = false) => {
            const ux = pts[1][0] - pts[0][0], uz = pts[1][2] - pts[0][2], ul = Math.hypot(ux, uz) || 1;
            const tip = pts.length === 3;
            for (const sign of [1, -1]) {
                const base = out.positions.length / 3;
                // Keep both sides of the blades bright. The sideways component
                // must still dominate the slope on the back of a splayed blade.
                const ny = undersideFirst ? -.97 * sign : .91;
                const horizontal = (undersideFirst ? .25 : .41) * sign / ul;
                pts.forEach((p, k) => {
                    out.positions.push(...p);
                    out.normals.push(-uz * horizontal, ny, ux * horizontal);
                    out.uvs.push(tip && k===2 ? .5 : k===0 || k===3 ? 0 : 1, vs[k]);
                });
                if (sign === 1) {
                    out.indices.push(base,base+1,base+2);
                    if(!tip)out.indices.push(base,base+2,base+3);
                } else {
                    out.indices.push(base,base+2,base+1);
                    if(!tip)out.indices.push(base,base+3,base+2);
                }
            }
        };
        // TexGen.crop paints green below V=.75, a gold ear up to .92 and
        // a muted straw tassel above it. Leave space for texture filtering.
        const maize = (x, z, scale) => {
            const h = 1.5 * scale * (0.85 + rnd() * 0.25), turn = rnd() * Math.PI;
            for (const a of [turn, turn + Math.PI / 2]) {   // the stalk, crossed for volume
                const dx = Math.cos(a) * 0.035, dz = Math.sin(a) * 0.035;
                panel([[x - dx, 0, z - dz], [x + dx, 0, z + dz], [x + dx * 0.7, h, z + dz * 0.7], [x - dx * 0.7, h, z - dz * 0.7]], [0, 0, 0.72, 0.72]);
            }
            for (let l = 0; l < 4; l++) {   // the leaves, spiralling up
                const a = turn + l * 2.4, y = h * (0.25 + l * 0.17), len = 0.5 + rnd() * 0.15;
                const dx = Math.cos(a), dz = Math.sin(a), w = 0.08;
                const mx=x+dx*len*.52, mz=z+dz*len*.52, my=y+len*.29;
                const left=[mx-dz*w,my,mz+dx*w], right=[mx+dz*w,my,mz-dx*w];
                panel([[x-dz*w*.44,y,z+dx*w*.44],[x+dz*w*.44,y,z-dx*w*.44],right,left],
                    [.15,.15,.46,.46],true);
                panel([left,right,[x+dx*len,y-.07,z+dz*len]],[.46,.46,.7],true);
            }
            const ca = turn + 1.2, sx = Math.sin(ca), cs = Math.cos(ca);   // the cob
            const cx = x + cs * 0.028, cz = z + sx * 0.028, cy = h * 0.55;
            panel([[cx - sx * 0.07, cy, cz + cs * 0.07], [cx + sx * 0.07, cy, cz - cs * 0.07],
                  [cx + sx * 0.05 + cs * 0.06, cy + 0.26, cz - cs * 0.05 + sx * 0.06],
                  [cx - sx * 0.05 + cs * 0.06, cy + 0.26, cz + cs * 0.05 + sx * 0.06]], [.79, .79, .89, .89]);
            const tx = Math.cos(turn) * .032, tz = Math.sin(turn) * .032;   // the tassel
            panel([[x - tx, h, z - tz], [x + tx, h, z + tz], [x + tx * 0.3, h + 0.2, z + tz * 0.3], [x - tx * 0.3, h + 0.2, z - tz * 0.3]], [.95, .95, 1, 1]);
        };
        const plant = (x, z, scale) => {
            if (crop === 'maize') return maize(x, z, scale);
            const blades = rice ? 9 : 7, turn = rnd() * Math.PI * 2;
            for (let b = 0; b < blades; b++) {
                const a = turn + b * Math.PI * 2 / blades + (rnd() - 0.5) * 0.5;
                const dx = Math.cos(a), dz = Math.sin(a);
                const h = H * scale * (0.75 + rnd() * 0.35), w = rice ? 0.075 : 0.05;
                // Splay the sheaf out from a common root. Preserve the plant
                // positions and random sequence in both field layouts.
                const rise = h + .02, lean = (rice ? .37 : .17) * h;
                const tx=x+dz*lean, tz=z-dx*lean;
                if(rice) {
                    panel([[x-dx*w,0,z-dz*w],[x+dx*w,0,z+dz*w],[tx,rise,tz]],[0,0,1]);
                } else {
                    const mx=x+dz*lean*.57, mz=z-dx*lean*.57, my=rise*.68;
                    panel([[x-dx*w*.62,0,z-dz*w*.62],[x+dx*w*.62,0,z+dz*w*.62],
                        [mx+dx*w*.52,my,mz+dz*w*.52],[mx-dx*w*.52,my,mz-dz*w*.52]],[0,0,.68,.68]);
                    panel([[mx-dx*w*1.72,my,mz-dz*w*1.72],[mx+dx*w*1.72,my,mz+dz*w*1.72],
                        [tx,rise,tz]],[.68,.68,1]);
                }
            }
        };
        if (layout === 'scatter') {
            // Clumps: a handful of planted patches, a few plants each, soil between.
            for (let c = 0; c < 14; c++) {
                const cx = (rnd() * 2 - 1) * (R - 0.7), cz = (rnd() * 2 - 1) * (R - 0.7), n = crop === 'maize' ? 2 + Math.floor(rnd() * 3) : 5 + Math.floor(rnd() * 5);
                for (let i = 0; i < n; i++) plant(cx + (rnd() - 0.5) * 1.3, cz + (rnd() - 0.5) * 1.3, 0.7 + rnd() * 0.35);
            }
        } else {
            // Evenly filled: rows across the field, plants close together along them.
            // Maize stands taller and wider apart than the grains.
            const rows = crop === 'maize' ? 7 : 11, per = crop === 'maize' ? 8 : 15;
            for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) {
                const z = -R + (r + 0.5) * (2 * R / rows), x = -R + (i + 0.5) * (2 * R / per);
                plant(x + (rnd() - 0.5) * 0.18, z + (rnd() - 0.5) * 0.12, 0.9 + rnd() * 0.2);
            }
        }
        return out;
    };

    // The mount is generated in game units. Y points up and Z points forward.
    // Each section is [height, back, front, half width, lateral offset].
    // The same grid works along the spine after a quarter turn.
    function makeMount(){
     const parts=[], coat='coat', mane='mane', M3D=window.M3D;
     const section=(label,mat,rows,sides=8,bone=null,spine=false)=>{
      const positions=[],indices=[],uvs=[],normals=[];
      for(let i=0;i<rows.length;i++){
       const [y,back,front,width,x=0]=rows[i];
       for(let j=0;j<sides;j++){
        const a=2*Math.PI*j/sides, X=x+width*Math.cos(a), Z=(back+front+(front-back)*Math.sin(a))*.5;
        positions.push(...(spine?[X,Z,-y]:[X,y,Z]));uvs.push(j/sides,i/(rows.length-1));normals.push(0,0,0);
        if(i>0){
         const u=(i-1)*sides+j,v=(i-1)*sides+(j+1)%sides;
         indices.push(u,v,u+sides,v,v+sides,u+sides);
        }
       }
      }
      // The narrow straps lie on the head. Their open rims follow the coat.
      if (!/^(noseband|bridle)/.test(label)) for(const end of [0,(rows.length-1)*sides]){
       for(let j=1;j<sides-1;j++)indices.push(...(end?[end,end+j,end+j+1]:[0,j+1,j]));
      }
      // Weight normals by face area, including both sides of the muzzle seam.
      for(let k=0;k<indices.length;k+=3){
       const [a,b,c]=indices.slice(k,k+3).map(v=>v*3),v=i=>positions.slice(i,i+3);
       const n=M3D.cross(M3D.sub(v(b),v(a)),M3D.sub(v(c),v(a)));
       for(const p of [a,b,c])for(let j=0;j<3;j++)normals[p+j]+=n[j];
      }
      for(let i=0;i<normals.length;i+=3)normals.splice(i,3,...M3D.normalize(normals.slice(i,i+3)));
      if(label==='cheek'){
       // Reuse the smooth rim normals on both sides of the material boundary.
       const rim=6*sides, split=rim*6, caps=(sides-2)*3;
       const segment=(start,end,idx)=>({
           positions:positions.slice(start*3,end*3),
           normals:normals.slice(start*3,end*3),
           uvs:uvs.slice(start*2,end*2),
           indices:idx.map(i=>i-start)
       });
       const head=indices.slice(0,split).concat(indices.slice(-2*caps,-caps));
       const nose=indices.slice(split,-2*caps).concat(indices.slice(-caps));
       parts.push({label,mat,bone,mesh:segment(0,rim+sides,head)});
       parts.push({label:'muzzle',mat:'nose',bone,mesh:segment(rim,positions.length/3,nose)});
      }else parts.push({label,mat,bone,mesh:{positions,indices,uvs,normals}});
     };
     const faceBone='head';
     // Rounded hindquarters, tucked belly, withers and breast, in one surface.
     section('body',coat,[
      [.85,.951,1.119,.09],[.772,.814,1.234,.223],[.586,.751,1.323,.307],
      [.409,.751,1.325,.312],[.216,.734,1.282,.282],[-.008,.673,1.277,.296],
      [-.29,.666,1.363,.309],[-.49,.708,1.394,.292],[-.669,.803,1.298,.229],
      [-.759,.958,1.184,.114]],10,null,true);
     section('neck',coat,[
      [1.874,.746,.854,.066],[1.82,.592,.927,.12],[1.691,.455,.909,.151],
      [1.55,.37,.784,.168],[1.365,.218,.752,.211],[1.204,.18,.774,.235],[1.028,.306,.717,.196]
     ],8,faceBone);
     section('mane',mane,[
      [1.891,.709,.824,.042],[1.839,.561,.76,.077],[1.72,.427,.611,.092],
      [1.564,.327,.477,.094],[1.407,.223,.384,.078],[1.301,.165,.271,.042]
     ],6,faceBone);
     section('cheek',coat,[
      [1.903,.767,.856,.068],[1.82,.677,.99,.148],[1.716,.671,1.067,.169],
      [1.609,.684,1.119,.159],[1.535,.765,1.153,.128],[1.478,.912,1.183,.108],
      [1.429,.979,1.209,.104],[1.391,.994,1.213,.105],[1.344,1.02,1.176,.084],[1.325,1.059,1.131,.053]
     ],10,faceBone);
     section('forelock',mane,[[1.914,.747,.854,.055],[1.861,.785,.952,.102],[1.795,.933,1.029,.064,-.018],[1.745,1.021,1.056,.012,-.056]],6,faceBone);
     section('tail',mane,[[1.244,-.781,-.683,.051],[1.16,-.913,-.703,.091],[.992,-.985,-.803,.082],[.745,-1.009,-.854,.089],[.541,-1.074,-.893,.097],[.363,-1.153,-1.015,.066],[.324,-1.16,-1.121,.019]],6);
     const dot=(id,material,x,y,z,w,h,d)=>section(id,material,[[y+h,z-.35*d,z+.35*d,w*.35,x],[y,z-d,z+d,w,x],[y-h,z-.35*d,z+.35*d,w*.35,x]],5,faceBone);
     for(const side of [-1,1]){
      const offset=(rows)=>rows.map(r=>r.concat(side*.174));
      const tag=side<0?'L':'R';
      section('foreleg'+tag,coat,offset([
       [1.084,.345,.525,.049],[.88,.275,.646,.13],[.711,.345,.574,.103],
       [.521,.408,.555,.065],[.461,.404,.562,.067],[.371,.426,.529,.047],
       [.211,.416,.504,.043],[.152,.404,.523,.057],[.082,.438,.554,.053]
      ]),6,'legF'+tag);
      section('hindleg'+tag,coat,offset([
       [1.082,-.559,-.401,.048],[.985,-.758,-.256,.14],[.817,-.697,-.23,.145],
       [.697,-.658,-.305,.107],[.503,-.672,-.502,.07],[.443,-.675,-.544,.062],
       [.372,-.634,-.537,.046],[.214,-.622,-.531,.044],[.155,-.635,-.514,.055],[.082,-.579,-.469,.052]
      ]),6,'legB'+tag);
      for(const [suffix,z] of [['B',-.51],['F',.516]]){
       section('hoof'+suffix+tag,'harness',offset([[.114,z-.093,z+.05,.058],[.033,z-.097,z+.118,.079],[0,z-.103,z+.121,.081]]),6,'leg'+suffix+tag);
      }
      section('ear'+tag,coat,[[2.041,.824,.839,.009,.136*side],[1.961,.743,.839,.042,.113*side],[1.842,.72,.825,.039,.084*side]],5,faceBone);
      section('eye'+tag,'hairBlack',[0.94,0.65,0,-0.65,-0.94].map(t=>{const r=Math.sqrt(1-t*t);return [1.702+.032*t,.979-.035*r,.979+.035*r,.025*r,.14*side]}),8,faceBone);
      dot('glint'+tag,'hairWhite',.157*side,1.714,.993,.006,.007,.006);
      dot('nostril'+tag,'harness',.079*side,1.395,1.167,.014,.017,.021);
     }

     // Tack can be hidden for the proportion study.
     section('noseband','harness',[[1.488,.878,1.196,.116],[1.46,.924,1.201,.113]],8,faceBone);
     for(const side of [-1,1]){
      const strap=(label,points,w)=>section(label+side,'harness',points.map(([x,y,z])=>[y,z-w,z+w,w,x*side]),4,faceBone);
      strap('bridle',[[.128,1.843,.756],[.172,1.659,.856],[.141,1.546,.918],[.106,1.472,.987]],.018);

      dot('stud'+side,'brassTrim',side*.17,1.657,.856,.017,.023,.023);
      section('saddle'+side,'cloth',[[1.278,-.381,.172,.051,.157*side],[1.181,-.414,.171,.045,.243*side],[1.006,-.413,.152,.04,.29*side],[.898,-.345,.126,.031,.286*side]],8);
      section('trim'+side,'blanket',[[.921,-.371,.14,.037,.288*side],[.866,-.302,.112,.029,.279*side]],8);
     }
     return parts;
    }
    // A slice of a low cone facing +Z, from angle a0 to a1: a painted quarter of a round shield.
    EngineMesh.wedge = (r, h, a0, a1, n = 6) => {
        const positions=[],normals=[],uvs=[],indices=[];
        const corner=(x,y,z,normal)=>{ positions.push(x,y,z); normals.push(...normal); uvs.push(x/r*.5+.5,y/r*.5+.5); return positions.length/3-1; };
        const tip=corner(0,0,h,[0,0,1]);
        for (let i=0,last;i<=n;i++) {
            const a=a0+(a1-a0)*i/n, x=Math.cos(a), y=Math.sin(a), q=corner(x*r,y*r,h*.35,[x*.35,y*.35,.87]);
            if (i) indices.push(tip,last,q);
            last=q;
        }
        return {positions,normals,uvs,indices};
    };
    // A cape cut from one piece of cloth: gathered at the shoulders, three soft folds, a round
    // hem, a front and a back. It hangs straight here; the shader bends it (drape in
    // atmosphere.js, EngineUnits.capeMotion). hang: how far down each corner lies, 0 to 1.
    EngineMesh.capeSheet = (top,hem,L,cols=8,rows=6) => {
        const positions=[],normals=[],uvs=[],indices=[],hang=[],at=(i,j)=>{
            const u=i/cols*2-1, c=j/rows, w=(top+(hem-top)*Math.pow(c,.75))/2;
            const wrap=.115*u*u*(1-.62*c), fold=.046*Math.cos(u*Math.PI*2.5)*(.10+.90*c)*(1-.35*u*u);
            return [u*w,-L*c*(1-.075*u*u*c),wrap+fold];
        };
        const n=(cols+1)*(rows+1);
        for (const back of [0,1]) for (let j=0;j<=rows;j++) for (let i=0;i<=cols;i++) {
            const a=at(Math.max(0,i-1),j),b=at(Math.min(cols,i+1),j),d=at(i,Math.max(0,j-1)),e=at(i,Math.min(rows,j+1)),q=at(i,j);
            const x=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],y=[d[0]-e[0],d[1]-e[1],d[2]-e[2]];
            let m=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]]; const l=(Math.hypot(...m)||1)*(back?-1:1); m=m.map(v=>v/l);
            const edge=(i===0||i===cols||j===rows)?0:1, t=.011*edge;
            positions.push(q[0]+m[0]*t,q[1]+m[1]*t,q[2]+m[2]*t); normals.push(...m); uvs.push(i/cols,j/rows); hang.push(j/rows);
        }
        for (let j=0;j<rows;j++) for (let i=0;i<cols;i++) { const a=j*(cols+1)+i,b=a+1,c=a+cols+1,d=c+1; indices.push(a,c,b,b,c,d, a+n,b+n,c+n,b+n,d+n,c+n); }
        return {positions,normals,uvs,indices,hang};
    };
    // Riders and coats share the same component meshes. Build only on first use.
    let mount;
    EngineMesh.mountParts = () => mount || (mount = makeMount());
    EngineMesh.horsePart = index => EngineMesh.mountParts()[index].mesh;
    window.EngineMesh = EngineMesh;
})();
