import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
    "./Mockup Data/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        xs: "420px",
      },
      colors: {
        base: {
          DEFAULT: "#F2F8F4",
          dark: "#07140D",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          dark: "#0E1C15",
        },
        accent: {
          blue: {
            50: "#E9F8F1",
            100: "#D3F0E2",
            200: "#A7E2C6",
            300: "#53D495",
            400: "#2DB672",
            500: "#2B9561",
            600: "#2F815A",
            700: "#26674A",
          },
          violet: {
            50: "#E8F7F0",
            100: "#D5F1E4",
            200: "#A8E2C7",
            300: "#47CB8E",
            400: "#31A36E",
            500: "#297B55",
            600: "#26674A",
            700: "#22543E",
          },
          teal: {
            50: "#EFFCFA",
            100: "#D8F6F0",
            200: "#B3ECE1",
            300: "#84DECD",
            400: "#5EEAD4",
            500: "#14B8A6",
            600: "#0D9488",
            700: "#0B7A70",
          },
          purple: {
            50: "#F5F3FF",
            100: "#EDE9FE",
            200: "#DDD6FE",
            300: "#C4B5FD",
            400: "#A78BFA",
            500: "#8B5CF6",
            600: "#7C3AED",
            700: "#6D28D9",
          },
          amber: {
            50: "#FFFBEB",
            100: "#FEF3C7",
            200: "#FDE68A",
            300: "#FCD34D",
            400: "#FBBF24",
            500: "#F59E0B",
            600: "#D97706",
            700: "#B45309",
          },
          cyan: {
            50: "#ECFEFF",
            100: "#E6F6ED",
            200: "#C7EFD9",
            300: "#A3E5C0",
            400: "#77D39F",
            500: "#34BD70",
            600: "#2C975C",
            700: "#29794D",
          },
          fuchsia: {
            50: "#FDF4FF",
            100: "#FAE8FF",
            200: "#F5D0FE",
            300: "#F0ABFC",
            400: "#E879F9",
            500: "#D946EF",
            600: "#C026D3",
            700: "#A21CAF",
          },
          orange: {
            50: "#FFF7ED",
            100: "#FFEDD5",
            200: "#FED7AA",
            300: "#FDBA74",
            400: "#FB923C",
            500: "#F97316",
            600: "#EA580C",
            700: "#C2410C",
          },
          deepblue: {
            50: "#E5F6EE",
            100: "#CEEFE0",
            200: "#A6E0C6",
            300: "#4ECD96",
            400: "#29895F",
            500: "#2A684D",
            600: "#225740",
            700: "#204835",
          },
        },
        graphite: {
          DEFAULT: "#1D2C25",
          light: "#32443b",
          dark: "#0E1A15",
        },
        status: {
          success: "#4ADE80",
          "success-bg": "#E9FBEF",
          "success-text": "#1E9152",
          warning: "#FBBF24",
          "warning-bg": "#FEF6E4",
          "warning-text": "#B4780A",
          danger: "#F87171",
          "danger-bg": "#FDEDED",
          "danger-text": "#C13A3A",
        },
        ink: {
          DEFAULT: "#132B20",
          muted: "#638976",
          dark: "#DCF3E8",
          "dark-muted": "#80AF99",
        },
      },
      fontFamily: {
        display: ["var(--font-automat)", "Arial", "system-ui", "sans-serif"],
        sans: ["var(--font-automat)", "Arial", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl2: "1.125rem",
        xl3: "1.75rem",
      },
      boxShadow: {
        "neu-raised":
          "0 10px 24px rgba(41,123,85,0.14), inset 0 1px 0 rgba(255,255,255,0.95)",
        "neu-raised-sm":
          "0 4px 12px rgba(41,123,85,0.10), inset 0 1px 0 rgba(255,255,255,0.95)",
        "neu-pressed":
          "inset 0 2px 6px rgba(41,123,85,0.14), inset 0 0 0 1px rgba(41,123,85,0.06)",
        "neu-raised-dark":
          "0 10px 24px rgba(0,0,0,0.40), inset 0 1px 0 rgba(255,255,255,0.07)",
        "neu-pressed-dark":
          "inset 0 2px 6px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,255,255,0.04)",
        glass:
          "0 8px 32px rgba(41,123,85,0.08), 0 1px 3px rgba(41,123,85,0.05), inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(255,255,255,0.25)",
        "glass-lg":
          "0 24px 56px rgba(41,123,85,0.20), 0 6px 16px rgba(41,123,85,0.09), inset 0 1px 0 rgba(255,255,255,0.95)",
        "glass-dark": "0 8px 32px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)",
      },
      backgroundImage: {
        "gradient-accent": "linear-gradient(135deg, #297B55 0%, #2B9561 55%, #2DB46E 100%)",
        "gradient-accent-soft":
          "linear-gradient(135deg, rgba(41,123,85,0.16) 0%, rgba(45,180,110,0.14) 100%)",
        "gradient-orchestration": "linear-gradient(135deg, #31A36E 0%, #26674A 100%)",
        "gradient-second-brain": "linear-gradient(135deg, #7C5CFA 0%, #297B55 100%)",
        "gradient-bridge": "linear-gradient(135deg, #2DB46E 0%, #297B55 100%)",
        "gradient-widgets": "linear-gradient(135deg, #39C379 0%, #26674A 100%)",
        "gradient-settings": "linear-gradient(135deg, #2DB672 0%, #22543E 100%)",
        "gradient-hero":
          "radial-gradient(circle at 20% 20%, rgba(83,212,149,0.45), transparent 50%), radial-gradient(circle at 80% 30%, rgba(45,180,110,0.28), transparent 50%), radial-gradient(circle at 50% 90%, rgba(192,234,214,0.55), transparent 50%)",
        "gradient-hero-dark":
          "radial-gradient(circle at 20% 15%, rgba(41,123,85,0.28), transparent 55%), radial-gradient(circle at 80% 25%, rgba(45,180,110,0.16), transparent 55%), radial-gradient(circle at 50% 95%, rgba(49,163,110,0.14), transparent 55%)",
        "grid-pattern":
          "linear-gradient(to right, rgba(41,123,85,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(41,123,85,0.07) 1px, transparent 1px)",
        "grid-pattern-dark":
          "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
        "grid-pattern-faint":
          "linear-gradient(to right, rgba(41,123,85,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(41,123,85,0.04) 1px, transparent 1px)",
        "grid-pattern-faint-dark":
          "linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)",
      },
      backgroundSize: {
        "grid-sm": "24px 24px",
        "grid-lg": "56px 56px",
      },
      transitionTimingFunction: {
        soft: "cubic-bezier(0.4, 0, 0.2, 1)",
      },
      keyframes: {
        fadeSlideIn: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        progressFill: {
          "0%": { width: "0%" },
          "100%": { width: "100%" },
        },
        iconPop: {
          "0%": { opacity: "0", transform: "scale(0.85)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        fadeInUp: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        iconBreathe: {
          "0%, 100%": { transform: "scale(1)" },
          "50%": { transform: "scale(1.08)" },
        },
        iconPing: {
          "0%": { transform: "scale(1)", opacity: "0.55" },
          "100%": { transform: "scale(1.9)", opacity: "0" },
        },
        stepPop: {
          "0%": { opacity: "0", transform: "scale(0.6)" },
          "60%": { opacity: "1", transform: "scale(1.1)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        stepArrow: {
          "0%": { opacity: "0", transform: "translateX(-4px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        typewriter: {
          from: { width: "0" },
          to: { width: "var(--type-w, 100%)" },
        },
        orbitSpin: {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
        orbitCounterSpin: {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(-360deg)" },
        },
      },
      animation: {
        "fade-slide-in": "fadeSlideIn 0.35s cubic-bezier(0.4, 0, 0.2, 1)",
        "progress-fill": "progressFill 5000ms linear forwards",
        "icon-pop": "iconPop 300ms ease-out",
        "fade-in-up": "fadeInUp 350ms ease-out",
        "icon-breathe": "iconBreathe 2s ease-in-out infinite",
        "icon-ping": "iconPing 1.8s cubic-bezier(0.4, 0, 0.2, 1) infinite",
        "step-pop": "stepPop 400ms cubic-bezier(0.34, 1.56, 0.64, 1) forwards",
        "step-arrow": "stepArrow 300ms ease-out forwards",
        typewriter: "typewriter 1s linear forwards",
        "orbit-spin": "orbitSpin 28s linear infinite",
        "orbit-counter-spin": "orbitCounterSpin 28s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
