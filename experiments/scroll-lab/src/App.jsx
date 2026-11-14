import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const balloons = [
  {
    name: "rojo",
    src: "/assets/globo-rojo.png",
    floatY: -12,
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
    floatY: 16,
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
    floatY: -18,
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
    floatY: 13,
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
    floatY: -15,
    floatRotation: 5,
    duration: 3.5,
    delay: 1,
    scrollX: -90,
    scrollY: -180,
    scrollRotation: 40,
    scrollScale: 1.15,
  },
];

function App() {
  const appRef = useRef(null);

  useEffect(() => {
    const context = gsap.context(() => {
      const media = gsap.matchMedia();
  
      media.add(
        {
          desktop: "(min-width: 701px)",
          mobile: "(max-width: 700px)",
          reduceMotion: "(prefers-reduced-motion: reduce)",
        },
        (context) => {
          const { desktop, mobile, reduceMotion } = context.conditions;
          const scrollEnd = desktop ? "+=900%" : "+=650%";
          const scrubAmount = desktop ? 1 : 0.4;
  
          if (reduceMotion) return;
  
          const distance = desktop ? 1 : 0.55;
          const floatFactor = mobile ? 0.65 : 1;

          // HEADER: APARECE Y DESAPARECE SEGÚN LA DIRECCIÓN DEL SCROLL
          const headerTween = gsap.to(".site-header", {
            yPercent: -110,
            autoAlpha: 0,
            duration: 0.6,
            ease: "power2.out",
            paused: true,
          });
          
          ScrollTrigger.create({
            start: 0,
            end: "max",
            onUpdate: (self) => {
              // Mantener el encabezado visible al inicio de la página.
              if (self.scroll() <= 2) {
                headerTween.reverse();
                return;
              }
          
              if (self.direction === 1) {
                // Scroll hacia abajo: ocultar.
                headerTween.play();
              } else {
                // Scroll hacia arriba: mostrar.
                headerTween.reverse();
              }
            },
          });
          
          // LÍNEA DE TIEMPO MAESTRA
          const masterTimeline = gsap.timeline({
            scrollTrigger: {
              trigger: ".visual-sequence",
              start: "top top",
              end: scrollEnd,
              scrub: scrubAmount,
              pin: ".visual-sequence__viewport",
              anticipatePin: 1,
              invalidateOnRefresh: true,
            },
          });
          
          // FASE 0: LOS GLOBOS CUBREN LA PRESENTACIÓN
          // Los globos entran desde abajo mientras la presentación sale hacia arriba.
          
          masterTimeline.fromTo(
            ".balloon-scene",
            { yPercent: 100 },
            { yPercent: 0, duration: 1, ease: "none" },
            0.6
          );
          
          masterTimeline.to(
            ".intro",
            { yPercent: -100, duration: 1, ease: "none" },
            0.6
          );

          // ESTIRAMIENTO SUTIL DEL TÍTULO
          masterTimeline.fromTo(
            ".intro__title-scale",
            { scaleY: 1 },
            {
              scaleY: 1.55,
              duration: 1,
              ease: "none",
            },
            0.6
          );
          
          // FASE 1: MOVIMIENTO DE LOS GLOBOS
          // Comienza cuando la escena de globos ya cubrió la presentación.
          balloons.forEach((balloon) => {
            masterTimeline.to(
              `.balloon--${balloon.name}`,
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
          
          // FASE 2: LOS GLOBOS SE ELEVAN
          // Descubren la fotografía como una cortina.
          masterTimeline.to(
            ".balloon-scene",
            {
              yPercent: -100,
              duration: 1,
              ease: "none",
            },
            2.6
          );
          
          // ZOOM DE ENTRADA DE LA FOTOGRAFÍA
          masterTimeline.fromTo(
            ".party-background img",
            {
              scale: 1,
            },
            {
              scale: 1.08,
              duration: 1,
              ease: "none",
            },
            2.6
          );
          
          // FASE 3: LA FOTOGRAFÍA PERMANECE VISIBLE
          // Se reserva un tramo antes de la entrada del panel.
          
          // FASE 4: ENTRADA DEL PANEL VIOLETA
          masterTimeline.fromTo(
            ".image-transition__overlay",
            {
              yPercent: 100,
            },
            {
              yPercent: 0,
              duration: 1,
              ease: "none",
            },
            4.6
          );
          
          // ZOOM DE SALIDA DE LA FOTOGRAFÍA
          masterTimeline.to(
            ".party-background img",
            {
              scale: 1,
              duration: 1.9,
              ease: "none",
            },
            3.7
          );
          
          // FASE 5: APARICIÓN DEL TEXTO DEL PANEL
          masterTimeline.fromTo(
            ".image-transition__content",
            {
              y: 70,
              autoAlpha: 0,
            },
            {
              y: 0,
              autoAlpha: 1,
              duration: 0.5,
              ease: "power2.out",
            },
            5.25
          );

  
          // FLOTACIÓN INDEPENDIENTE DE LOS GLOBOS
          balloons.forEach((balloon) => {
            gsap.to(
              `.balloon--${balloon.name} .balloon__image`,
              {
                y: balloon.floatY * floatFactor,
                rotation: balloon.floatRotation * floatFactor,
                duration: balloon.duration,
                delay: balloon.delay,
                repeat: -1,
                yoyo: true,
                ease: "sine.inOut",
              }
            );
          });
        }
      );
  
      return () => media.revert();
    }, appRef);
  
    return () => context.revert();
  }, []);

  return (
    <main ref={appRef}>
      <header className="site-header">
        <a className="brand" href="#inicio">
          SNB <span>SCROLL LAB</span>
        </a>
        <span className="header-label">EXPERIMENTO 01 / SCROLL</span>
      </header>

      <section className="visual-sequence" id="escena">
        <div className="visual-sequence__viewport">

          {/* CAPA 0: PRESENTACIÓN INICIAL */}
          <section className="intro" id="inicio">
            <span className="eyebrow">LABORATORIO VISUAL · 001</span>
          
          <div className="intro__title-wrapper">
            <div className="intro__title-scale">
              <h1>
                Movimiento
                <br />
                <span>en cada scroll.</span>
              </h1>
            </div>
          </div>
          
            <p>
              Una exploración visual de elementos flotantes,
              profundidad y movimiento vinculados al desplazamiento.
            </p>
          
            <a className="scroll-indicator" href="#escena">
              <span className="scroll-line" />
              DESPLAZATE PARA EXPLORAR
            </a>
          </section>
      
         {/* CAPA 1: FOTOGRAFÍA DE FONDO */}
          <div className="party-background">
            <img
              src="/assets/fiesta-neon.jpg"
              alt="Ambientación de fiesta con luces y decoración"
            />
          </div>
          
          {/* CAPA 2: ESCENA DE GLOBOS */}
          <div className="balloon-scene">
            <div className="stage-heading">
              <span>EXPERIMENTO 01</span>
              <span>FLOATING ELEMENTS</span>
            </div>
          
            <div className="balloon-field">
              {balloons.map((balloon) => (
                <div
                  key={balloon.name}
                  className={`balloon balloon--${balloon.name}`}
                >
                  <img
                    className="balloon__image"
                    src={balloon.src}
                    alt=""
                    aria-hidden="true"
                    draggable="false"
                  />
                </div>
              ))}
            </div>
          
            <div className="stage-caption">
              <span>SCROLL CONTROLLED ANIMATION</span>
              <span>GSAP + SCROLLTRIGGER</span>
            </div>
          </div>
          
          {/* CAPA 3: PANEL VIOLETA */}
          <div className="image-transition__overlay">
            <div className="image-transition__content">
              <span className="eyebrow">SNB REPRESENTACIONES</span>
          
              <h2>
                Cada celebración
                <br />
                merece algo especial.
              </h2>
          
              <p>
                Encontrá todo lo necesario para acompañar
                cada momento de celebración.
              </p>
            </div>
          </div>
      
        </div>
      </section>

      <section className="outro">
        <span className="eyebrow">FIN DEL EXPERIMENTO 01</span>
        <h2>El movimiento transforma la experiencia.</h2>
        <p>
          Cada elemento tiene su propia trayectoria.
          Volvé a desplazarte para explorar la animación nuevamente.
        </p>
        <a href="#inicio" className="back-link">
          VOLVER AL INICIO ↑
        </a>
      </section>

      <footer className="site-footer">
        <span>SERVERLESS SOLUTIONS</span>
        <span>VISUAL EXPERIMENTS / 2026</span>
      </footer>
    </main>
  );
}

export default App;
