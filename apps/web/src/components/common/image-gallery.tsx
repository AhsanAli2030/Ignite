'use client';

import { useState } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { AspectRatio } from '@/components/ui/aspect-ratio';
import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from '@/components/ui/carousel';

interface GalleryImage {
  id: string | number;
  src: string;
  alt?: string;
}

interface ImageGalleryProps {
  images: GalleryImage[];
  aspectRatio?: number;
  className?: string;
}

export function ImageGallery({ images, aspectRatio = 16 / 9, className }: ImageGalleryProps) {
  const [thumbApi, setThumbApi] = useState<CarouselApi | undefined>(undefined);
  const [activeIndex, setActiveIndex] = useState(0);

  if (!images.length) return null;

  const activeImage = images[activeIndex];

  const handleThumbnailClick = (index: number) => {
    setActiveIndex(index);
    // Only for "keep selected thumb in view" when thumbnails overflow
    thumbApi?.scrollTo(index);
  };

  return (
    <div className={cn('w-full space-y-4', className)}>
      {/* Main Image */}
      <AspectRatio ratio={aspectRatio} className="overflow-hidden rounded-lg bg-muted">
        <Image
          src={activeImage.src}
          alt={activeImage.alt ?? `Image ${activeImage.id}`}
          fill
          className="object-cover"
          priority={activeIndex === 0}
          sizes="(min-width: 768px) 600px, 100vw"
        />
      </AspectRatio>

      {/* Thumbnail Carousel */}
      {images.length > 1 && (
        <Carousel
          setApi={setThumbApi}
          opts={{ align: 'start', loop: false }}
          className="w-full"
        >
          <CarouselContent className="-ml-2">
            {images.map((image, index) => (
              <CarouselItem key={image.id} className="basis-1/4 pl-2 sm:basis-1/5 md:basis-1/6">
                <button
                  type="button"
                  onClick={() => handleThumbnailClick(index)}
                  aria-label={`View image ${index + 1}`}
                  aria-current={activeIndex === index}
                  className={cn(
                    'relative w-full overflow-hidden rounded-md transition-all',
                    'ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    activeIndex === index ? 'ring-2 ring-primary' : 'opacity-70 hover:opacity-100'
                  )}
                >
                  <AspectRatio ratio={1}>
                    <Image
                      src={image.src}
                      alt={image.alt ?? `Thumbnail ${image.id}`}
                      fill
                      className="object-cover"
                      sizes="120px"
                    />
                  </AspectRatio>
                </button>
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
      )}
    </div>
  );
}
