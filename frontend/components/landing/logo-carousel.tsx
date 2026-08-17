import Image from "next/image";

const BRANDS = [
  { name: "Haldia Institute of Technology", src: "/logos/haldia.png" },
  { name: "ICMAI", src: "/logos/icmai.jpg" },
  { name: "Bashundhara Group", src: "/logos/bashundhara.svg" },
  { name: "Woodlands Hospitals", src: "/logos/woodlands.png" },
  { name: "Ambuja", src: "/logos/ambuja.svg" },
];

function LogoChip({ name, src }: { name: string; src: string }) {
  return (
    <div className="flex h-16 min-w-[180px] shrink-0 items-center justify-center rounded-xl border border-graphite/5 bg-white px-6 shadow-neu-raised-sm dark:border-white/10">
      <Image
        src={src}
        alt={name}
        width={140}
        height={40}
        className="h-8 w-auto object-contain grayscale transition-all duration-200 ease-soft hover:grayscale-0"
      />
    </div>
  );
}

export function LogoCarousel() {
  const track = [...BRANDS, ...BRANDS];

  return (
    <div className="group relative w-full overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
      <div className="flex w-max animate-marquee gap-4 group-hover:[animation-play-state:paused]">
        {track.map((brand, i) => (
          <LogoChip key={`${brand.name}-${i}`} name={brand.name} src={brand.src} />
        ))}
      </div>
    </div>
  );
}
