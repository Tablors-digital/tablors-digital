import type { ReactNode } from "react";
import { Navbar } from "@/components/marketing/navbar";
import { Footer } from "@/components/marketing/footer";
import { ScrollProgress } from "@/components/marketing/scroll-progress";
import { MarketingScrollScope } from "@/components/marketing/motion/marketing-scroll-scope";
import { TablorOpening } from "@/components/marketing/tablor-opening";

// Runs before first paint. Hides the opening gate for returning visitors
// (already opened/skipped), deep links (#hash) and every route but "/",
// so nobody sees a flash of the gate. Must stay in sync with the checks
// in tablor-opening.tsx.
const GATE_GUARD = `(function(){try{var g=document.querySelector("[data-tablor-gate]");if(!g)return;if(location.pathname!=="/"||location.hash){g.hidden=true;g.style.display="none"}}catch(e){}})();`;

// DEV ONLY. Browser extensions (autofill / password managers) stamp
// `fdprocessedid` on every <button> and <input> before React hydrates,
// which triggers the "tree hydrated but some attributes didn't match"
// console error. This strips the attribute as soon as it appears.
// It is not rendered at all in production builds.
const STRIP_EXTENSION_ATTRS = `(function(){try{var A="fdprocessedid";function s(n){if(n.nodeType===1){if(n.hasAttribute(A))n.removeAttribute(A);var l=n.querySelectorAll("["+A+"]");for(var i=0;i<l.length;i++)l[i].removeAttribute(A)}}s(document.documentElement);new MutationObserver(function(m){for(var i=0;i<m.length;i++){var r=m[i];if(r.type==="attributes")r.target.removeAttribute(A);else for(var j=0;j<r.addedNodes.length;j++)s(r.addedNodes[j])}}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:[A]})}catch(e){}})();`;

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="tablor-marketing relative flex min-h-screen flex-col">
      {process.env.NODE_ENV !== "production" && (
        <script dangerouslySetInnerHTML={{ __html: STRIP_EXTENSION_ATTRS }} />
      )}

      <TablorOpening />
      <script dangerouslySetInnerHTML={{ __html: GATE_GUARD }} />
      {/* Without JS the gate can't be opened, so never show it. */}
      <noscript>
        <style>{`[data-tablor-gate]{display:none!important}`}</style>
      </noscript>

      <div aria-hidden="true" className="mkt-grain" />
      <MarketingScrollScope />
      <ScrollProgress />
      <Navbar />
      {/* Reserves the space the fixed header would otherwise cover.
          Kept in sync with the `scrollMarginTop: "4.25rem"` used
          throughout the page's section anchors. */}
      <div aria-hidden="true" className="h-[4.25rem]" />
      <main className="relative z-[2] flex-1">{children}</main>
      <Footer />
    </div>
  );
}