import React, { useEffect, useState } from 'react';
import { recolorFabric } from '../utils/fabricRecolor';

type ImgProps = React.ImgHTMLAttributes<HTMLImageElement>;

interface RecolorableImageProps extends Omit<ImgProps, 'src'> {
  src: string;
  /** Colour to apply to the fabric only. `null` shows the original image. */
  colorHex?: string | null;
  /** Optional grayscale mask uploaded in the admin: white recolours, black is protected. */
  colorMask?: string | null;
  /** Optional white-on-black mask for pixels that must remain exactly original. */
  protectMask?: string | null;
}

/**
 * Product image that recolours only the fabric of the product when a colour is chosen.
 * Logos, text, stripes, graphics and the background stay untouched. Whenever the fabric
 * cannot be identified reliably, the original image is shown.
 */
export const RecolorableImage: React.FC<RecolorableImageProps> = ({ src, colorHex, colorMask, protectMask, ...imgProps }) => {
  const [recolored, setRecolored] = useState<{ key: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!colorHex || !src) return;
    let cancelled = false;
    recolorFabric(src, colorHex, colorMask || undefined, protectMask || undefined).then((url) => {
      if (!cancelled) setRecolored({ key: `${src}|${colorMask || 'auto'}|${protectMask || 'none'}|${colorHex}`, url });
    });
    return () => {
      cancelled = true;
    };
  }, [src, colorHex, colorMask, protectMask]);

  // While a new colour is being computed, keep the previous recolouring of the same image to avoid flicker.
  const displaySrc =
    colorHex && recolored && recolored.url && recolored.key.startsWith(`${src}|${colorMask || 'auto'}|${protectMask || 'none'}|`) ? recolored.url : src;

  return <img {...imgProps} src={displaySrc} />;
};
