import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

import "./LandingHero.css";

gsap.registerPlugin(ScrollTrigger);

// ---------------------------------------------------------------------------
// Datos de los globos — valores validados en el laboratorio
// ---------------------------------------------------------------------------

const balloons = [
  {
    name: "rojo",
    src: "/assets/globo-rojo.png",
    floatY: -18,
    floatRotation: 4,
    duration: 3.2,
    delay: 0,
    scrollX: -180,
    scrollY: -260,
    scrollRotation: -28,
    scrollScale: 0.75,
  },
  {
    name: "rosa",
    src: "/assets/globo-rosa.png",
    floatY: 24,
    floatRotation: -5,
    duration: 4.1,
    delay: 0.4,
    scrollX: 170,
    scrollY: -340,
    scrollRotation: 32,
    scrollScale: 0.85,
  },
  {
    name: "celeste",
    src: "/assets/globo-celeste.png",
    floatY: -27,
    floatRotation: 3,
    duration: 3.7,
    delay: 0.8,
    scrollX: -120,
    scrollY: 250,
    scrollRotation: 22,
    scrollScale: 1.2,
  },
  {
    name: "violeta",
    src: "/assets/globo-violeta.png",
    floatY: 20,
    floatRotation: -4,
    duration: 4.5,
    delay: 0.2,
    scrollX: 200,
    scrollY: 180,
    scrollRotation: -35,
    scrollScale: 0.7,
  },
  {
    name: "naranja",
    src: "/assets/globo-naranja.png",
    floatY: -23,
    floatRotation: 5,
    duration: 3.5,
    delay: 1,
    scrollX: -90,
    scrollY: -180,
    scrollRotation: 40,
    scrollScale: 1.15,
  },
];

// ---------------------------------------------------------------------------
// Props opcionales para los datos de contacto del panel final.
// Se incorporarán en la Etapa 4.
// ---------------------------------------------------------------------------

export default function LandingHero({ telefono, email, onContacto }) {
  const heroRef = useRef(null);

  useEffect(() => {
    const context = gsap.context(() => {
      const media = gsap.matchMedia();

      media.add(
        {
          desktop: "(min-width: 701px)",
          mobile: "(max-width: 700px)",
          reduceMotion: "(prefers-reduced-motion: reduce)",
        },
        (ctx) => {
          const { desktop, mobile, reduceMotion } = ctx.conditions;

          // Sin animaciones si el usuario prefiere movimiento reducido.
          if (reduceMotion) return;

          // Parámetros responsivos — valores validados en el laboratorio.
          const scrollEnd   = desktop ? "+=900%" : "+=650%";
          const scrubAmount = desktop ? 1        : 0.4;
          const distance    = desktop ? 1        : 0.55;
          const floatFactor = mobile  ? 0.65     : 1;

          // -----------------------------------------------------------------
          // LÍNEA DE TIEMPO MAESTRA
          // -----------------------------------------------------------------

          const masterTimeline = gsap.timeline({
            scrollTrigger: {
              trigger: ".lh-visual-sequence",
              start: "top top",
              end: scrollEnd,
              scrub: scrubAmount,
              pin: ".lh-visual-sequence__viewport",
              anticipatePin: 1,
              invalidateOnRefresh: true,
            },
          });

          // -----------------------------------------------------------------
          // FASE 0: LOS GLOBOS CUBREN LA PRESENTACIÓN
          // Los globos entran desde abajo mientras la presentación sale hacia arriba.
          // -----------------------------------------------------------------

          masterTimeline.fromTo(
            ".lh-balloon-scene",
            { yPercent: 100 },
            { yPercent: 0, duration: 1, ease: "none" },
            0.6
          );

          masterTimeline.to(
            ".lh-intro",
            { yPercent: -100, duration: 1, ease: "none" },
            0.6
          );

          // Estiramiento vertical del texto — el logo permanece estático.
          masterTimeline.fromTo(
            ".lh-intro__title-scale",
            { scaleY: 1 },
            { scaleY: 1.65, duration: 1, ease: "none" },
            0.6
          );

          // -----------------------------------------------------------------
          // FASE 1: MOVIMIENTO DE LOS GLOBOS
          // Comienza cuando la escena de globos ya cubrió la presentación.
          // -----------------------------------------------------------------

          balloons.forEach((balloon) => {
            masterTimeline.to(
              `.lh-balloon--${balloon.name}`,
              {
                x: balloon.scrollX * distance,
                y: balloon.scrollY * distance,
                rotation: balloon.scrollRotation,
                scale: balloon.scrollScale,
                duration: 1,
                ease: "none",
              },
              1.6
            );
          });

          // Revelado secuencial de izquierda a derecha — una palabra por vez.
          // Las tres animaciones se distribuyen dentro de la Fase 1 (1.6 → 2.6)
          // sin superposición. El scrub revierte el efecto al scrollear hacia arriba.
          masterTimeline.fromTo(
            ".lh-word--1 .lh-word__reveal",
            { clipPath: "inset(0 100% 0 0)" },
            { clipPath: "inset(0 0% 0 0)", duration: 0.34, ease: "none" },
            1.6
          );
          masterTimeline.fromTo(
            ".lh-word--2 .lh-word__reveal",
            { clipPath: "inset(0 100% 0 0)" },
            { clipPath: "inset(0 0% 0 0)", duration: 0.34, ease: "none" },
            1.94
          );
          masterTimeline.fromTo(
            ".lh-word--3 .lh-word__reveal",
            { clipPath: "inset(0 100% 0 0)" },
            { clipPath: "inset(0 0% 0 0)", duration: 0.32, ease: "none" },
            2.28
          );

          // -----------------------------------------------------------------
          // FASE 2: LOS GLOBOS SE ELEVAN
          // Descubren la fotografía como una cortina.
          // -----------------------------------------------------------------

          masterTimeline.to(
            ".lh-balloon-scene",
            { yPercent: -100, duration: 1, ease: "none" },
            2.6
          );

          // Zoom de acercamiento — sincronizado con la elevación de los globos.
          masterTimeline.fromTo(
            ".lh-party-background img",
            { scale: 1 },
            { scale: 1.12, duration: 1, ease: "none" },
            2.6
          );

          // -----------------------------------------------------------------
          // FASE 3: LA FOTOGRAFÍA PERMANECE VISIBLE
          // Se reserva un tramo antes de la entrada del panel.
          // -----------------------------------------------------------------

          // Zoom de alejamiento — inicio encadenado, fin sincronizado con la
          // cobertura completa de la fotografía por el panel (posición 5.6).
          masterTimeline.to(
            ".lh-party-background img",
            { scale: 0.92, duration: 1.9, ease: "none" },
            3.7
          );

          // -----------------------------------------------------------------
          // FASE 4: ENTRADA DEL PANEL FINAL
          // -----------------------------------------------------------------

          masterTimeline.fromTo(
            ".lh-panel",
            { yPercent: 100 },
            { yPercent: 0, duration: 1, ease: "none" },
            4.6
          );

          // -----------------------------------------------------------------
          // FASE 5: APARICIÓN DEL TEXTO DEL PANEL
          // -----------------------------------------------------------------

          masterTimeline.fromTo(
            ".lh-panel__content",
            { y: 70, autoAlpha: 0 },
            { y: 0, autoAlpha: 1, duration: 0.5, ease: "power2.out" },
            5.25
          );

          // -----------------------------------------------------------------
          // FLOTACIÓN INDEPENDIENTE DE LOS GLOBOS
          // Animación cíclica, separada de la timeline maestra.
          // -----------------------------------------------------------------

          balloons.forEach((balloon) => {
            gsap.to(`.lh-balloon--${balloon.name} .lh-balloon__image`, {
              y: balloon.floatY * floatFactor,
              rotation: balloon.floatRotation * floatFactor,
              duration: balloon.duration,
              delay: balloon.delay,
              repeat: -1,
              yoyo: true,
              ease: "sine.inOut",
            });
          });
        }
      );

      return () => media.revert();
    }, heroRef);

    return () => context.revert();
  }, []);

  return (
    <div ref={heroRef} className="lh-root">

      {/* ------------------------------------------------------------------ */}
      {/* SECUENCIA VISUAL                                                     */}
      {/* ------------------------------------------------------------------ */}

      <section className="lh-visual-sequence" id="lh-escena">
        <div className="lh-visual-sequence__viewport">

          {/* CAPA 0: PRESENTACIÓN INICIAL */}
          <section className="lh-intro" id="lh-inicio">

            {/* Video de fondo — detrás de todo el contenido */}
            <video
              className="lh-intro__video"
              src="/assets/video-snb-optimized.mp4"
              autoPlay
              loop
              muted
              playsInline
              aria-hidden="true"
            />

            {/* Capa de oscurecimiento — opacidad ajustable por CSS */}
            <div className="lh-intro__overlay" aria-hidden="true" />

            {/* Texto animado — único elemento con scaleY */}
            <div className="lh-intro__title-wrapper">
              <div className="lh-intro__title-scale">
                <p className="lh-intro__name">Sebastián Brancaleone</p>
                <p className="lh-intro__subtitle">Representaciones Comerciales</p>
              </div>
            </div>

            <a className="lh-scroll-indicator" href="#lh-escena">
              <span className="lh-scroll-line" />
              DESPLAZATE PARA EXPLORAR
            </a>

          </section>

          {/* CAPA 1: FOTOGRAFÍA DE FONDO */}
          <div className="lh-party-background">
            <img
              src="/assets/fiesta-neon-optimized.webp"
              alt="Ambientación de fiesta con luces y decoración"
            />
          </div>

          {/* CAPA 2: ESCENA DE GLOBOS */}
          <div className="lh-balloon-scene">

            <div className="lh-stage-heading">
              {["COTILLÓN", "REPOSTERÍA", "DESCARTABLES"].map((word, i) => (
                <div key={word} className={`lh-word lh-word--${i + 1}`}>
                  <span className="lh-word__base">{word}</span>
                  <span className="lh-word__reveal" aria-hidden="true">{word}</span>
                </div>
              ))}
            </div>

            <div className="lh-balloon-field">
              {balloons.map((balloon) => (
                <div
                  key={balloon.name}
                  className={`lh-balloon lh-balloon--${balloon.name}`}
                >
                  <img
                    className="lh-balloon__image"
                    src={balloon.src}
                    alt=""
                    aria-hidden="true"
                    draggable="false"
                  />
                </div>
              ))}
            </div>

          </div>

          {/* CAPA 3: PANEL FINAL */}
          <div className="lh-panel">
            <div className="lh-panel__content">

              <p className="lh-panel__tagline">
                Más de 40 años conectando marcas y comercios.
              </p>

              {/* Zona de contacto — preparada para recibir datos por props */}
              {(telefono || email || onContacto) && (
                <div className="lh-panel__contact">
                  {telefono && (
                    <a
                      href={`https://wa.me/${telefono.replace(/\D/g, "")}`}
                      className="lh-panel__contact-link"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {telefono}
                    </a>
                  )}
                  {email && (
                    <a
                      href={`mailto:${email}`}
                      className="lh-panel__contact-link"
                    >
                      {email}
                    </a>
                  )}
                  {onContacto && (
                    <button
                      className="lh-panel__contact-btn"
                      onClick={onContacto}
                    >
                      Contactar
                    </button>
                  )}
                </div>
              )}

            </div>
          </div>

        </div>
      </section>

    </div>
  );
}
