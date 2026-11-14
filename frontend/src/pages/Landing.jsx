import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

import logoSNB from "../assets/logo-snb.png";
import { Mail, Phone } from "lucide-react";

import LandingHero from "./landing/LandingHero";
import "./Landing.css";

gsap.registerPlugin(ScrollTrigger);

export default function Landing() {
  const headerRef = useRef(null);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    // Si el usuario prefiere movimiento reducido, no se crea ningún tween
    // ni ScrollTrigger. El encabezado permanece visible sin animaciones.
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReducedMotion) return;

    // Tween pausado — la lógica de scroll lo controla.
    const hideTween = gsap.to(header, {
      yPercent: -110,
      autoAlpha: 0,
      duration: 0.5,
      ease: "power2.out",
      paused: true,
    });

    const st = ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: (self) => {
        // Mantener visible cuando se está en el tope de la página.
        if (self.scroll() <= 2) {
          hideTween.reverse();
          return;
        }
        if (self.direction === 1) {
          hideTween.play();
        } else {
          hideTween.reverse();
        }
      },
    });

    return () => {
      st.kill();
      hideTween.kill();
    };
  }, []);

  return (
    <div className="landing">

      <header ref={headerRef} className="landing-header">
        <img
          src={logoSNB}
          alt="SNB"
          className="landing-logo"
        />

        <nav className="landing-nav">
          <Link to="/">Inicio</Link>
          <Link to="/login" className="nav-login">Comprar</Link>
        </nav>
      </header>

      <LandingHero
        onContacto={() => window.open("https://wa.me/5492216116321", "_blank", "noopener,noreferrer")}
      />

      <footer className="landing-footer">

        <div>
          <img src={logoSNB} alt="SNB" className="footer-logo" />
          <p>Ventas mayoristas</p>
        </div>

        <div>
          <p>
            <a
              href="mailto:sebabranca@gmail.com"
              style={{
                textDecoration: "none",
                color: "inherit",
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              <Mail size={16} style={{ marginRight: "8px", verticalAlign: "middle", color: "#6e1423" }} />
              sebabranca@gmail.com
            </a>
          </p>
          <p>
            <a
              href="https://wa.me/5492216116321"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                textDecoration: "none",
                color: "inherit",
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              <Phone size={16} style={{ marginRight: "8px", verticalAlign: "middle", color: "#6e1423" }} />
              +54 9 221 611-6321
            </a>
          </p>
        </div>

      </footer>

    </div>
  );
}
