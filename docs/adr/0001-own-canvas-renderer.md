# Own Canvas 2D renderer instead of tldraw, Excalidraw or Konva

We draw Boards with a small hand-written Canvas 2D renderer that reads straight from the shared document, using only helper libraries such as `perfect-freehand` (and optionally `rough.js`). tldraw and Excalidraw already solve multi-user sync, which is the very problem this project exists to explore. Scene-graph libraries like Konva or Fabric would hold a second copy of Board state that we'd have to keep in step with the CRDT. We accept fewer tools and less polish in exchange.
