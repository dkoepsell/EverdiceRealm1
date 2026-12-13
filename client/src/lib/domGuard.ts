// Browser translation (Chrome's "Translate this page") and some extensions
// rewrite text nodes React owns. React then calls removeChild/insertBefore on a
// node that is no longer where it left it, the DOM throws "The node to be removed
// is not a child of this node", and the error boundary replaces the whole page.
// That was ~80% of all client crashes in production, mostly on the first-run
// screens (/dashboard, /characters, /begin). Making these two calls tolerant is
// the standard workaround (facebook/react#11538): the stale node is simply
// skipped, and React's next render repairs the view.
export function installDomGuard(): void {
  if (typeof Node !== "function" || !Node.prototype) return;
  const proto = Node.prototype as Node & { __everdiceGuard?: boolean };
  if (proto.__everdiceGuard) return;
  proto.__everdiceGuard = true;

  const removeChild = proto.removeChild;
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) {
      console.warn("[domGuard] skipped removeChild of a node moved by the browser (translation or an extension).");
      return child;
    }
    return removeChild.call(this, child) as T;
  };

  const insertBefore = proto.insertBefore;
  proto.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
    if (ref && ref.parentNode !== this) {
      console.warn("[domGuard] insertBefore reference was moved by the browser; appending instead.");
      return insertBefore.call(this, node, null) as T;
    }
    return insertBefore.call(this, node, ref) as T;
  };
}
