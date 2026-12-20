import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Larghezza minima (px) per passare al layout "wide": sotto è la colonna
 * compatta del telefono, sopra le schermate tab passano a due colonne e i
 * contenitori si centrano con una larghezza massima (desktop, tablet
 * orizzontale e finestre del browser).
 */
export const WIDE_BREAKPOINT = 768;

/**
 * Altezza della tab bar custom (variante "materiale" di app/(tabs)/_layout),
 * al netto degli inset gestiti. Serve per calcolare il padding sotto
 * l'ultimo elemento degli scroll che devono passare sopra la barra
 * (es. la sessione di allenamento attivo).
 */
export const TAB_BAR_HEIGHT = 54;

/**
 * Padding inferiore per lo scroll delle schermate dentro le tab.
 *
 * Su iOS le NativeTabs usano la barra nativa traslucida: la scena continua
 * sotto la barra, quindi senza riserva l'ultimo elemento viene coperto.
 * `useSafeAreaInsets().bottom` nella schermata tab include gia' la barra
 * (e la home indicator): sommarla a `TAB_BAR_HEIGHT` falsava lo spazio
 * (barra contata due volte). Usiamo quindi il massimo tra i due piu' 8px
 * di respiro; gli inset automatici sono disattivati sui trigger per non
 * sommare un secondo inset. Android/web restano sul padding base.
 */
export function useTabScrollBottomPadding(base = 24): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === "ios"
    ? Math.max(insets.bottom, TAB_BAR_HEIGHT) + 8
    : base;
}

/**
 * Classi per il contenuto di una schermata "a piena pagina" (es. la
 * sessione di allenamento attivo): colonna centrata con larghezza massima
 * su desktop. Sul telefono non ha effetto (max-w-3xl è più largo dello
 * schermo) quindi si può applicare sempre, senza breakpoint.
 */
export const CENTERED_CONTENT = "mx-auto w-full max-w-3xl";

/**
 * true quando la finestra è abbastanza larga per il layout wide.
 *
 * Hook condiviso: prima il breakpoint era duplicato in ogni schermata e
 * modale (con anche valori inline), rischiando derives diverse fra loro.
 */
export function useIsWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}
