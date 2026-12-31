export const OWNER_EMAIL = 'zzninety7@gmail.com';

export function buildStarterSeed(ownerId = 'seed-owner') {
  const now = new Date().toISOString();

  return {
    siteProfile: {
      brandName: 'zzninety7',
      headline: 'Software, graphic design, and quiet visual studies.',
      subheadline:
        'A personal studio and digital archive by zzninety7 — independent applications you can download, modernist graphic design, and photographs collected along the way.',
      aboutBio:
        'Welcome to zzninety7.com. This space brings together the three disciplines I care most about: building focused software tools, exploring Swiss-inspired graphic design and identity systems, and documenting architecture and landscapes through photography. Everything here is curated directly from my studio — feel free to browse the galleries, inspect the design studies, or download any of the applications I have built.',
      location: 'United States',
      availability: 'Independent Studio · Open to Collaborations',
      contactEmail: 'zzninety7@gmail.com',
      githubUrl: 'https://github.com/Z3BR',
      instagramUrl: 'https://www.zzninety7.com',
      heroImageUrl: '/images/hero-studio.jpg',
      heroCaption: '00 — Studio Desk, Morning Light & Grid Study',
      ownerId,
      updatedAt: now
    },
    projects: [
      {
        id: 'proj-daycare-tracker',
        title: 'Daycare Tracker',
        category: 'Mobile App',
        year: '2026',
        summary:
          'A 100% offline, privacy-first Android & iOS mobile app for parents and caregivers to track daycare attendance, custom daily rates, pay periods, daily notes, and payment invoices.',
        details:
          'Built with Capacitor 7 and Vite for Google Play and the Apple App Store. Includes durable native on-device storage (Android SharedPreferences and iOS NSUserDefaults), tactile haptics for calendar check-ins and payment logging, native Share Sheet CSV & JSON export for Dependent Care FSA and tax records, and automated GitHub Actions builds.',
        imageUrl: '/images/daycare-tracker-feature.png',
        projectUrl: '/daycare/',
        tags: 'Installable PWA, Android APK, Offline-First, CSV Tax Export',
        featured: true,
        isPublic: true,
        order: 0,
        ownerId,
        createdAt: now
      },
      {
        id: 'proj-grid-ruler',
        title: 'GridRuler Desktop Utility',
        category: 'Software',
        year: '2026',
        summary:
          'A lightweight pixel-and-column overlay for designers and developers to verify Swiss grids, baseline rhythm, and spacing directly over any application window.',
        details:
          'Built to solve a recurring friction in my own design workflow: checking typographic baselines and 12-column proportions across desktop apps without exporting screenshots. Features customizable gutter ratios, keyboard snap presets, and zero background CPU overhead.',
        imageUrl: '/images/hero-studio.jpg',
        projectUrl: '#apps',
        tags: 'Desktop App, Layout Grids, Productivity',
        featured: true,
        isPublic: true,
        order: 1,
        ownerId,
        createdAt: now
      },
      {
        id: 'proj-atelier-monograph',
        title: 'Form & Space Editorial System',
        category: 'Web',
        year: '2025',
        summary:
          'An interactive architectural archive and typographic reading layout pairing high-resolution photography with disciplined modular grid rules.',
        details:
          'Designed and engineered from scratch with an emphasis on reading comfort, clean image prioritization, and tactile print-inspired proportions that adapt seamlessly from wide studio monitors to handheld screens.',
        imageUrl: '/images/design-editorial.jpg',
        projectUrl: '#design',
        tags: 'Editorial Web, Typography, Art Direction',
        featured: true,
        isPublic: true,
        order: 2,
        ownerId,
        createdAt: now
      },
      {
        id: 'proj-palette-lab',
        title: 'PaletteLab Color Engine',
        category: 'Creative Tech',
        year: '2025',
        summary:
          'A perceptually uniform OKLCH color studio that extracts editorial color palettes from photography and verifies WCAG contrast automatically.',
        details:
          'Combines image sampling with print-inspired neutral ramp generation so graphic designers and front-end builders can move from a photograph to a balanced color token system in seconds.',
        imageUrl: '/images/design-brand.jpg',
        projectUrl: '#apps',
        tags: 'Color Science, OKLCH, Design Tooling',
        featured: false,
        isPublic: true,
        order: 3,
        ownerId,
        createdAt: now
      }
    ],
    designs: [
      {
        id: 'design-konstruktive-poster',
        title: 'Konstruktive Form — Exhibition Poster',
        discipline: 'Posters',
        year: '2026',
        medium: 'Vector Grid · Archival Cotton Print',
        dimensions: '50 × 70 cm',
        notes:
          'A personal tribute to mid-century Swiss International Style poster construction. Built on a strict 6×8 modular grid balancing heavy carbon geometry against warm vermilion accents and deliberate negative space.',
        imageUrl: '/images/design-poster.jpg',
        aspect: 'portrait',
        isPublic: true,
        order: 1,
        ownerId,
        createdAt: now
      },
      {
        id: 'design-atelier-identity',
        title: 'Monogram & Tactile Stationery Suite',
        discipline: 'Brand Identity',
        year: '2025',
        medium: 'Blind Deboss · Matte Black Foil on 600gsm Cotton',
        dimensions: 'Full Identity System',
        notes:
          'An identity exploration centered on a crisp geometric monogram, minimal stationery hierarchy, and understated packaging. Designed to feel quiet in the hand while remaining sharp at micro sizes.',
        imageUrl: '/images/design-brand.jpg',
        aspect: 'landscape',
        isPublic: true,
        order: 2,
        ownerId,
        createdAt: now
      },
      {
        id: 'design-arch-monograph',
        title: 'Architectural Form / Space — Book Spread',
        discipline: 'Editorial',
        year: '2025',
        medium: 'Editorial Layout · Swiss Grid Typography',
        dimensions: '21 × 28 cm Spread',
        notes:
          'Publication layout study combining stark architectural concrete photography with generous outer margins, micro-captioned plate indices, and crisp grotesque body columns.',
        imageUrl: '/images/design-editorial.jpg',
        aspect: 'portrait',
        isPublic: true,
        order: 3,
        ownerId,
        createdAt: now
      }
    ],
    apps: [
      {
        id: 'app-daycare-tracker',
        name: 'Daycare Tracker',
        tagline:
          '100% offline Android APK & installable PWA for daycare attendance, pay periods, and CSV tax invoices — no subscriptions.',
        description:
          'Privacy-first app for parents and caregivers to track daycare attendance, custom daily rates, pay periods, daily notes, and payment invoices. Launch the installable PWA directly at /daycare/ or install the signed Android APK.',
        version: 'v1.0.0',
        platform: 'Android APK · Installable PWA · iOS',
        fileSize: '4.2 MB',
        releaseDate: 'Dec 2026',
        downloadUrl: '/daycare/downloads/Daycare-Tracker-v1.0.0.apk',
        sourceUrl: 'https://github.com/Z3BR/daycare-tracker-app',
        releaseNotes:
          'v1.0.0 — Full offline attendance calendar, pay period calculator, touch-and-hold payment logging with haptics, CSV/JSON invoice export, installable PWA at /daycare/, and direct Android APK.',
        sha256: 'Hosted directly at /daycare/downloads/Daycare-Tracker-v1.0.0.apk',
        downloads: 0,
        isPublic: true,
        order: 0,
        ownerId,
        createdAt: now
      },
      {
        id: 'app-grid-ruler',
        name: 'GridRuler CLI & Overlay Kit',
        tagline: 'Portable layout grid generator and screen-ratio reference utility for web and print designers.',
        description:
          'Generate precise SVG column grids, baseline overlays, and CSS grid templates from a single command. Includes ready-to-drop browser overlay snippets and print margin calculators.',
        version: 'v1.4.2',
        platform: 'macOS · Windows · Linux',
        fileSize: '4.8 KB',
        releaseDate: 'Dec 2026',
        downloadUrl: '/downloads/grid-ruler-v1.4.2.zip',
        sourceUrl: 'https://github.com/Z3BR',
        releaseNotes:
          'v1.4.2 — Added golden-ratio and 12-column Swiss poster presets, improved SVG export precision, and included standalone zero-dependency Node script + browser bookmarklet.',
        sha256: 'included-in-package-manifest',
        downloads: 0,
        isPublic: true,
        order: 1,
        ownerId,
        createdAt: now
      },
      {
        id: 'app-palette-lab',
        name: 'PaletteLab Token Exporter',
        tagline: 'Extract balanced light/dark editorial color ramps and export CSS custom properties instantly.',
        description:
          'A compact standalone HTML + CLI toolkit for crafting harmonious neutral and accent color palettes with automatic WCAG AA/AAA contrast checking.',
        version: 'v2.1.0',
        platform: 'Web · macOS · Windows',
        fileSize: '5.4 KB',
        releaseDate: 'Nov 2026',
        downloadUrl: '/downloads/palette-lab-v2.1.0.zip',
        sourceUrl: 'https://github.com/Z3BR',
        releaseNotes:
          'v2.1.0 — Added offline single-file HTML palette inspector, warm-stone neutral presets, and direct CSS variables export.',
        sha256: 'included-in-package-manifest',
        downloads: 0,
        isPublic: true,
        order: 2,
        ownerId,
        createdAt: now
      },
      {
        id: 'app-exif-clean',
        name: 'PhotoPrep & EXIF Checklist',
        tagline: 'Fast batch image preparation script for web galleries, lossless resizing, and metadata hygiene.',
        description:
          'Designed for photographers publishing personal galleries: cleanly strips GPS coordinates, optimizes dimensions for fast web loading, and preserves crisp color profiles.',
        version: 'v1.0.3',
        platform: 'macOS · Linux · Windows',
        fileSize: '3.9 KB',
        releaseDate: 'Oct 2026',
        downloadUrl: '/downloads/photoprep-v1.0.3.zip',
        sourceUrl: 'https://github.com/Z3BR',
        releaseNotes:
          'v1.0.3 — Added WebP/AVIF batch conversion presets and safe non-destructive output folder structure.',
        sha256: 'included-in-package-manifest',
        downloads: 0,
        isPublic: true,
        order: 3,
        ownerId,
        createdAt: now
      }
    ],
    photos: [
      {
        id: 'photo-atrium-sunlight',
        title: 'Diagonal Light in Travertine Atrium',
        location: 'Modern Art Pavilion',
        camera: '35mm · f/4 · ISO 100',
        capturedDate: 'Autumn 2026',
        series: 'Architecture',
        caption:
          'Late afternoon light cutting cleanly across travertine stone and cast concrete walkways.',
        imageUrl: '/images/photo-atrium.jpg',
        isPublic: true,
        order: 1,
        ownerId,
        createdAt: now
      },
      {
        id: 'photo-pacific-mist',
        title: 'Basalt Sea Stacks in Morning Fog',
        location: 'Pacific Coastline',
        camera: '50mm · f/5.6 · ISO 200',
        capturedDate: 'Summer 2026',
        series: 'Coast',
        caption:
          'Low tide stillness before sunrise lifted the silver marine layer off the rocky cove.',
        imageUrl: '/images/photo-coast.jpg',
        isPublic: true,
        order: 2,
        ownerId,
        createdAt: now
      },
      {
        id: 'photo-studio-morning',
        title: 'Morning Light at the Studio Desk',
        location: 'Home Studio',
        camera: '28mm · f/2.8 · ISO 160',
        capturedDate: 'Winter 2026',
        series: 'Studio',
        caption:
          'Quiet desk setup between typography sketches, software builds, and coffee.',
        imageUrl: '/images/hero-studio.jpg',
        isPublic: true,
        order: 3,
        ownerId,
        createdAt: now
      }
    ]
  };
}

export function buildCommunityStarterSeed(ownerId = 'zzninety7-studio') {
  const now = new Date().toISOString();

  return {
    communityWorks: [
      {
        id: 'cw-swiss-poster-study',
        title: 'Grid & Balance — Poster Typography Experiment',
        category: 'Graphic Design',
        summary:
          'Testing asymmetric Swiss grid ratios and contrasting warm vermilion geometry against matte archival paper. Curious how the spacing feels around the bottom caption block.',
        imageUrl: '/images/design-poster.jpg',
        projectUrl: '#design',
        shareMode: 'feedback',
        feedbackPrompt:
          'Would love tips on typographic hierarchy, margin balance, or alternative color pairings!',
        likedBy: [],
        likesCount: 0,
        isPublic: true,
        ownerId,
        ownerHandle: 'zzninety7_studio',
        createdAt: now
      },
      {
        id: 'cw-daycare-dark-ui',
        title: 'Daycare Tracker — Offline Calendar Dark UI',
        category: 'Apps & Code',
        summary:
          'Sharing the final dark-slate mobile calendar and payment invoice screens from Daycare Tracker v1.0.0. Built to stay fast, readable, and completely offline on Android & iOS.',
        imageUrl: '/images/daycare-tracker-feature.png',
        projectUrl: '/daycare/',
        shareMode: 'showcase',
        feedbackPrompt: '',
        likedBy: [],
        likesCount: 0,
        isPublic: true,
        ownerId,
        ownerHandle: 'zzninety7_studio',
        createdAt: now
      }
    ],
    blogPosts: [
      {
        id: 'blog-welcome-chat',
        title: 'Welcome to the zzninety7.com Community — Introduce Yourself & Chat',
        topic: 'General Chat',
        body:
          'Welcome to the open community board for zzninety7.com! Claim your own @handle to share what you have been building, designing, or photographing.\n\nUse this thread to say hello, drop links to projects you are working on, suggest improvements for the site, or chat about anything related to graphic design, apps, and creative tools.',
        projectTag: 'zzninety7.com',
        likedBy: [],
        likesCount: 0,
        isPublic: true,
        authorId: ownerId,
        authorHandle: 'zzninety7_studio',
        createdAt: now
      },
      {
        id: 'blog-daycare-tracker-ideas',
        title: 'Daycare Tracker v1.0.0 — Feedback, Tips & Feature Ideas',
        topic: 'Daycare Tracker',
        body:
          'Daycare Tracker is now live right here at /daycare/ as an installable PWA along with a direct Android APK download.\n\nIf you have tried tracking attendance, pay periods, or exporting CSV tax invoices, drop your thoughts below! What features or quality-of-life improvements would make v1.1 even more useful for parents and caregivers?',
        projectTag: 'Daycare Tracker',
        likedBy: [],
        likesCount: 0,
        isPublic: true,
        authorId: ownerId,
        authorHandle: 'zzninety7_studio',
        createdAt: now
      }
    ]
  };
}

