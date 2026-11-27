import { ElementType, ReactNode, useEffect, useRef, useState } from "react";

/* Revela o bloco com uma entrada suave quando ele entra na tela (destino: src/components/Reveal.tsx).
   Sem IntersectionObserver, o conteúdo aparece direto. */
export default function Reveal({ as: Tag = "div", className = "", children }: { as?: ElementType; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (!("IntersectionObserver" in window)) { setSeen(true); return; }
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } },
      { rootMargin: "0px 0px -8% 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  const T = Tag as any;
  return <T ref={ref} className={`reveal${seen ? " is-in" : ""} ${className}`.trim()}>{children}</T>;
}