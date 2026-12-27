// The chunks' batches share pages of buffers since build 1521 (GLCore.toPage). For a test that
// reads one batch: every batch gets a page of its own, whose buffers are the mesh as uploaded.
module.exports = G => {
    G.toPage = (gl, pages, key, mesh, shadow) => {
        const page = { buf: shadow ? G.createShadowBuffers(gl, mesh) : G.createMeshBuffers(gl, mesh), corners: mesh.positions.length / 3, indices: mesh.indices.length };
        pages.list.push(page);
        return { page, base: 0, first: 0 };
    };
    return G;
};
