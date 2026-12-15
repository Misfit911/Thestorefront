
"use client";

import { useEffect, useState } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";

const headlines = [
  "From DMs to instant orders.",
  "List Smarter. Sell Everywhere.",
  
  "One Upload. Three Ways to Sell.",
  "Your Shop. Your Store. Your Rules.",
];

export function AnimatedHeadline() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [cycle, setCycle] = useState(0);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const timers = [
      setTimeout(() => setActiveIndex(1), 4_000),
      setTimeout(() => setActiveIndex(2), 8_000),
      setTimeout(() => setActiveIndex(3), 12_000),
      setTimeout(() => {
        setActiveIndex(0);
        setCycle((previous) => previous + 1);
      }, 20_000),
    ];

    return () => timers.forEach(clearTimeout);
  }, [cycle]);

  return (
    <div className="mx-auto flex min-h-[7.5rem] w-full max-w-4xl items-center justify-center overflow-hidden md:min-h-[9rem]">
      <AnimatePresence mode="wait" initial={false}>
        <motion.h1
          key={activeIndex}
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { x: "100%", opacity: 0 }
          }
          animate={{ x: 0, opacity: 1 }}
          exit={
            prefersReducedMotion
              ? { opacity: 0 }
              : { x: "-100%", opacity: 0 }
          }
          transition={{
            duration: prefersReducedMotion ? 0.2 : 0.65,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-3 text-center text-3xl font-medium leading-tight text-ink sm:text-3xl md:text-3xl lg:text-5xl"
        >
          {headlines[activeIndex]}
        </motion.h1>
      </AnimatePresence>
    </div>
  );
}
