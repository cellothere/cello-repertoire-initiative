import { useState } from 'react';
import { NextPage } from 'next';
import Link from 'next/link';
import FadeImage from '@/components/fade-image';
import { useRouter } from 'next/router';
import { FaArrowRight, FaSearch } from 'react-icons/fa';
import { SpeedInsights } from '@vercel/speed-insights/next';
import Seo from '@/components/seo';

const FEATURES: { href: string; src: string; focus?: number; label: string; description: string }[] = [
  {
    href: '/cello-music',
    src: '/assets/cellist3.webp',
    // Without scroll motion, phones show the cello's body (f-holes and bow) rather than the middle of the picture.
    focus: 0.45,
    label: 'Cello Music',
    description: 'Search the catalogue by level, instrumentation, composer and more.',
  },
  {
    href: '/featured-databases',
    src: '/assets/whatsNew.webp',
    label: 'Featured Databases',
    description: 'Music by women, queer, Black, Indigenous, disabled and neurodivergent, and living composers, plus free sheet music.',
  },
  {
    href: '/contribute',
    src: '/assets/contribute.webp',
    label: 'Contribute',
    description: 'Suggest a piece or teaching resource for our catalogue.',
  },
];

const LEVEL_SHORTCUTS = [
  { label: 'Beginner', levels: ['Early Beginner', 'Beginner', 'Late Beginner'] },
  { label: 'Intermediate', levels: ['Early Intermediate', 'Intermediate', 'Late Intermediate'] },
  { label: 'Advanced', levels: ['Early Advanced', 'Advanced'] },
  { label: 'Professional', levels: ['Professional'] },
];

const levelHref = (levels: string[]) =>
  `/cello-music?${levels.map((level) => `level=${encodeURIComponent(level)}`).join('&')}`;

const Home: NextPage = () => {
  const router = useRouter();
  const [query, setQuery] = useState('');

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    // A search covers the whole site (pages/search.tsx); an empty one just opens the catalogue.
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/cello-music');
  };

  return (
    <>
      <Seo description="Discover music that resonates with you and your students: a searchable database of level-appropriate cello repertoire featuring under-recognized and underrepresented composers." />

      <section className="parallax-scope relative overflow-hidden bg-brand-gradient text-white">
        {/* As the banner scrolls away, the colour waves sink slower than the page and the text drifts down and fades. */}
        <div className="parallax-bg absolute inset-0" aria-hidden="true">
          <div className="hero-waves" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.15),transparent_45%)]" />
        </div>
        <div className="parallax-fg container relative mx-auto px-4 py-12 text-center md:py-24">
          <h1 className="reveal text-4xl font-bold tracking-tight md:text-6xl">Teach. Learn. Perform.</h1>
          <p style={{ '--i': 2 } as React.CSSProperties} className="reveal mx-auto mt-3 max-w-2xl text-lg text-white/90 md:mt-4 md:text-xl">
            Discover music that resonates with you and your students.
          </p>

          <form onSubmit={search} role="search" style={{ '--i': 4 } as React.CSSProperties} className="reveal mx-auto mt-7 flex max-w-xl gap-2 rounded-2xl bg-white p-1.5 shadow-2xl sm:mt-8 sm:p-2">
            <div className="relative flex-1">
              <FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                enterKeyHint="search"
                placeholder="Search music, composers, books…"
                aria-label="Search music, composers, resources and books"
                className="h-full w-full rounded-xl py-3 pl-10 pr-3 text-gray-900 placeholder:text-gray-500 focus:outline-none"
              />
            </div>
            <button type="submit" className="btn-primary rounded-xl px-4 sm:px-5" aria-label="Find music">
              <span className="hidden sm:inline">Find music</span>
              <FaArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>

          <div style={{ '--i': 6 } as React.CSSProperties} className="reveal mt-6 flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="w-full text-white/80 sm:w-auto">Browse by level:</span>
            {LEVEL_SHORTCUTS.map((shortcut) => (
              <Link
                key={shortcut.label}
                href={levelHref(shortcut.levels)}
                className="rounded-full bg-white/15 px-4 py-2 font-medium text-white ring-1 ring-inset ring-white/25 transition duration-300 ease-out-expo hover:-translate-y-0.5 hover:bg-white/25 active:bg-white/30 sm:px-3 sm:py-1"
              >
                {shortcut.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-8 md:py-16" aria-label="Explore">
        <div className="grid gap-4 md:grid-cols-3 md:gap-6">
          {FEATURES.map((feature, index) => (
            // Cards below the fold fade up as they arrive; each picture drifts a little inside its frame as the card
            // crosses the screen, and a soft light follows the pointer.
            <div key={feature.href} className="scroll-reveal">
              <Link
                href={feature.href}
                style={{ '--i': index } as React.CSSProperties}
                className="reveal card-scope spotlight spotlight-dark group relative block aspect-[4/3] overflow-hidden rounded-2xl bg-slate-800 shadow-lg transition-transform duration-300 ease-out-expo active:scale-[0.98] sm:aspect-[2/1] md:aspect-[3/4]"
              >
                <div
                  className="parallax-img parallax-tall absolute md:inset-0"
                  style={feature.focus ? ({ '--focus': feature.focus } as React.CSSProperties) : undefined}
                >
                  <FadeImage
                    src={feature.src}
                    alt=""
                    fill
                    priority={index === 0}
                    sizes="(min-width: 768px) 33vw, 100vw"
                    // Ready-made 1000px WebP copies of the PNGs, served as-is (no image optimization needed).
                    unoptimized
                    className="object-cover group-hover:scale-105"
                  />
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white sm:p-6">
                  <h2 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
                    {feature.label}
                    <FaArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </h2>
                  <p className="mt-0.5 text-sm text-white/85 sm:mt-1 sm:text-base">{feature.description}</p>
                </div>
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-gray-200 bg-white">
        <div className="scroll-reveal container mx-auto max-w-3xl px-4 py-10 text-center md:py-16">
          <h2 className="text-2xl font-bold md:text-3xl">Our mission</h2>
          <span className="ink-underline mx-auto mt-3 block h-1 w-16 rounded-full bg-brand-gradient" aria-hidden="true" />
          <p className="mt-3 text-base leading-relaxed text-gray-700 sm:mt-4 sm:text-lg">
            We provide teachers, students, and performers with a searchable database of level-appropriate musical
            literature and teaching resources, featuring works by under-recognized and underrepresented composers.
          </p>
          <Link href="/about-us" className="mt-6 inline-flex items-center gap-2 font-semibold text-teal-700 hover:underline">
            Learn more about us
            <FaArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <SpeedInsights />
    </>
  );
};

export default Home;
