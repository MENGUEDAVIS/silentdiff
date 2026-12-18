"use client";

import { useEffect, useRef } from "react";
import styles from "./entry.module.css";

export function ReadingProof({
  name,
  label,
  display,
  charge,
  monthly,
  yearly,
  excerpt,
}: {
  name: string;
  label: string;
  display: string;
  charge: string;
  monthly: string;
  yearly: string;
  excerpt: string;
}) {
  const proof = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = proof.current;
    if (
      !element ||
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        element.dataset.reveal = "true";
        observer.disconnect();
      },
      { threshold: 0.38 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <figure ref={proof} className={styles.proof}>
      <figcaption>
        <b>{name}</b>
        <span>{label}</span>
      </figcaption>
      <div className={styles.receipt}>
        <div>
          <b>{monthly}</b>
          {display}
        </div>
        <svg
          width="74"
          height="42"
          viewBox="0 0 74 42"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 30 Q28 2 68 17 M54 4 L69 17 L52 25" pathLength="1" />
        </svg>
        <div>
          <b>{yearly}</b>
          {charge}
        </div>
      </div>
      <blockquote>
        <mark>{excerpt}</mark>
      </blockquote>
    </figure>
  );
}
