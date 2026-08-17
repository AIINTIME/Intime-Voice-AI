import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      screens: {
        xs: "420px",
      },
      colors: {
        base: {
          DEFAULT: "#F7F8FC",
          dark: "#05060A",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          dark: "#161B2E",
        },
        accent: {
          blue: {
            50: "#EEF7FF",
            100: "#DCEEFF",
            200: "#B8DDFF",
            300: "#8FC9FF",
            400: "#6EC1FF",
            500: "#3B9EFF",
            600: "#2483E8",
            700: "#1C68B8",
          },
          violet: {
            50: "#F4F1FF",
            100: "#EAE3FF",
            200: "#D3C4FF",
            300: "#BBA3FE",
            400: "#A78BFA",
            500: "#7C5CFC",
            600: "#6440E0",
            700: "#4E30B0",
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
            100: "#CFFAFE",
            200: "#A5F3FC",
            300: "#67E8F9",
            400: "#22D3EE",
            500: "#06B6D4",
            600: "#0891B2",
            700: "#0E7490",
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
            50: "#EEF2FF",
            100: "#E0E7FF",
            200: "#C7D2FE",
            300: "#A5B4FC",
            400: "#4C6EF5",
            500: "#2F4CDB",
            600: "#1D3FBF",
            700: "#1E3A8A",
          },
        },
        graphite: {
          DEFAULT: "#1E293B",
          light: "#334155",
          dark: "#0F172A",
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
          DEFAULT: "#1E2333",
          muted: "#6B7280",
          dark: "#E7EAF5",
          "dark-muted": "#8B93AC",
        },
      },
      fontFamily: {
        display: ["var(--font-merriweather)", "Georgia", "serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        montserrat: ["var(--font-montserrat)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl2: "1rem",
        xl3: "1.5rem",
      },
      boxShadow: {
        "neu-raised":
          "6px 6px 16px rgba(30,35,51,0.08), -6px -6px 16px rgba(255,255,255,0.9)",
        "neu-raised-sm":
          "3px 3px 8px rgba(30,35,51,0.08), -3px -3px 8px rgba(255,255,255,0.9)",
        "neu-pressed":
          "inset 3px 3px 8px rgba(30,35,51,0.10), inset -3px -3px 8px rgba(255,255,255,0.8)",
        "neu-raised-dark":
          "6px 6px 16px rgba(0,0,0,0.35), -6px -6px 16px rgba(255,255,255,0.03)",
        "neu-pressed-dark":
          "inset 3px 3px 8px rgba(0,0,0,0.4), inset -3px -3px 8px rgba(255,255,255,0.02)",
        glass: "0 8px 32px rgba(59,158,255,0.10)",
        "glass-dark": "0 8px 32px rgba(0,0,0,0.45)",
      },
      backgroundImage: {
        "gradient-accent": "linear-gradient(135deg, #6EC1FF 0%, #7C5CFC 100%)",
        "gradient-accent-soft":
          "linear-gradient(135deg, rgba(110,193,255,0.18) 0%, rgba(124,92,252,0.18) 100%)",
        "gradient-orchestration": "linear-gradient(135deg, #A78BFA 0%, #7C3AED 100%)",
        "gradient-second-brain": "linear-gradient(135deg, #E879F9 0%, #C026D3 100%)",
        "gradient-bridge": "linear-gradient(135deg, #FBBF24 0%, #D97706 100%)",
        "gradient-widgets": "linear-gradient(135deg, #FB923C 0%, #EA580C 100%)",
        "gradient-settings": "linear-gradient(135deg, #4C6EF5 0%, #1D3FBF 100%)",
        "gradient-hero":
          "radial-gradient(circle at 20% 20%, rgba(110,193,255,0.35), transparent 50%), radial-gradient(circle at 80% 30%, rgba(124,92,252,0.30), transparent 50%), radial-gradient(circle at 50% 90%, rgba(110,193,255,0.20), transparent 50%)",
        "gradient-hero-dark":
          "radial-gradient(circle at 20% 15%, rgba(59,158,255,0.24), transparent 55%), radial-gradient(circle at 80% 25%, rgba(124,92,252,0.20), transparent 55%), radial-gradient(circle at 50% 95%, rgba(59,158,255,0.14), transparent 55%)",
        "grid-pattern":
          "linear-gradient(to right, rgba(15,23,42,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.06) 1px, transparent 1px)",
        "grid-pattern-dark":
          "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
        "grid-pattern-faint":
          "linear-gradient(to right, rgba(15,23,42,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.035) 1px, transparent 1px)",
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
