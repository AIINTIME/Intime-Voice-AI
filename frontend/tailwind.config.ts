import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      screens: {
        xs: "420px",
      },
      colors: {
        base: {
          DEFAULT: "#F3F7FF",
          dark: "#070E22",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          dark: "#0E1830",
        },
        accent: {
          blue: {
            50: "#EEF5FF",
            100: "#DCEBFF",
            200: "#BCD7FF",
            300: "#8EC1FF",
            400: "#4FA3FF",
            500: "#1B82F5",
            600: "#1D6FE0",
            700: "#1D4ED8",
          },
          violet: {
            50: "#EFF4FF",
            100: "#E0EBFF",
            200: "#C2D6FF",
            300: "#93B4FB",
            400: "#5B8DF6",
            500: "#2563EB",
            600: "#1D4ED8",
            700: "#1E40AF",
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
          DEFAULT: "#10264A",
          muted: "#6882A8",
          dark: "#E6EEFF",
          "dark-muted": "#8FA6CC",
        },
      },
      fontFamily: {
        display: ["var(--font-inter)", "system-ui", "sans-serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        montserrat: ["var(--font-montserrat)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl2: "1.125rem",
        xl3: "1.75rem",
      },
      boxShadow: {
        "neu-raised":
          "0 10px 24px rgba(37,99,235,0.14), inset 0 1px 0 rgba(255,255,255,0.95)",
        "neu-raised-sm":
          "0 4px 12px rgba(37,99,235,0.10), inset 0 1px 0 rgba(255,255,255,0.95)",
        "neu-pressed":
          "inset 0 2px 6px rgba(37,99,235,0.14), inset 0 0 0 1px rgba(37,99,235,0.06)",
        "neu-raised-dark":
          "0 10px 24px rgba(0,0,0,0.40), inset 0 1px 0 rgba(255,255,255,0.07)",
        "neu-pressed-dark":
          "inset 0 2px 6px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,255,255,0.04)",
        glass:
          "0 8px 32px rgba(37,99,235,0.08), 0 1px 3px rgba(37,99,235,0.05), inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(255,255,255,0.25)",
        "glass-lg":
          "0 24px 56px rgba(37,99,235,0.20), 0 6px 16px rgba(37,99,235,0.09), inset 0 1px 0 rgba(255,255,255,0.95)",
        "glass-dark": "0 8px 32px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)",
      },
      backgroundImage: {
        "gradient-accent": "linear-gradient(135deg, #2563EB 0%, #1B82F5 55%, #0EA5FF 100%)",
        "gradient-accent-soft":
          "linear-gradient(135deg, rgba(37,99,235,0.16) 0%, rgba(14,165,255,0.14) 100%)",
        "gradient-orchestration": "linear-gradient(135deg, #5B8DF6 0%, #1D4ED8 100%)",
        "gradient-second-brain": "linear-gradient(135deg, #7C5CFA 0%, #2563EB 100%)",
        "gradient-bridge": "linear-gradient(135deg, #0EA5FF 0%, #2563EB 100%)",
        "gradient-widgets": "linear-gradient(135deg, #22B8F5 0%, #1D4ED8 100%)",
        "gradient-settings": "linear-gradient(135deg, #4FA3FF 0%, #1E40AF 100%)",
        "gradient-hero":
          "radial-gradient(circle at 20% 20%, rgba(142,193,255,0.45), transparent 50%), radial-gradient(circle at 80% 30%, rgba(14,165,255,0.28), transparent 50%), radial-gradient(circle at 50% 90%, rgba(207,226,255,0.55), transparent 50%)",
        "gradient-hero-dark":
          "radial-gradient(circle at 20% 15%, rgba(37,99,235,0.28), transparent 55%), radial-gradient(circle at 80% 25%, rgba(14,165,255,0.16), transparent 55%), radial-gradient(circle at 50% 95%, rgba(91,141,246,0.14), transparent 55%)",
        "grid-pattern":
          "linear-gradient(to right, rgba(37,99,235,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.07) 1px, transparent 1px)",
        "grid-pattern-dark":
          "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
        "grid-pattern-faint":
          "linear-gradient(to right, rgba(37,99,235,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.04) 1px, transparent 1px)",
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
