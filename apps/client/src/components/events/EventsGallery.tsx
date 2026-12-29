type GalleryItem = {
  id: string;
  kind: 'photo' | 'video';
  title: string;
  src?: string;
};

// Static placeholder data. Super Admin ke upload API ke baad yahin se data aayega.
const GALLERY_ITEMS: GalleryItem[] = [
  { id: 'g1', kind: 'photo', title: 'Delhi event - opening', src: '/events/delhi-opening.jpg' },
  { id: 'g2', kind: 'photo', title: 'Delhi event - session', src: '/events/delhi-session.jpg' },
  { id: 'g3', kind: 'video', title: 'Delhi event - highlights', src: '/events/delhi-highlights.mp4' },
  { id: 'g4', kind: 'photo', title: 'Delhi event - group photo', src: '/events/delhi-group.jpg' },
];

export function EventsGallery() {
  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-slate-900">Past events gallery</h2>
      <p className="mt-1 text-sm text-slate-500">Delhi event ki photos aur videos.</p>
      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        {GALLERY_ITEMS.map((item) => (
          <div key={item.id} className="overflow-hidden rounded-xl border border-slate-200">
           {item.src ? (
          item.kind === 'video' ? (
            <video src={item.src} controls className="aspect-video w-full bg-black object-cover" />
          ) : (
            <img src={item.src} alt={item.title} className="aspect-video w-full object-cover" />
          )
        ) : (
          <div className="flex aspect-video items-center justify-center bg-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {item.kind === 'video' ? 'Video' : 'Photo'}
          </div>
        )}
            <div className="p-3">
              <p className="text-sm font-medium text-slate-900">{item.title}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}