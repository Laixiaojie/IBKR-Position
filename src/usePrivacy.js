import { inject, ref } from "vue";

export function usePrivacy() {
  const numbersHidden = inject("numbersHidden", ref(false));
  const displayNumber = value => numbersHidden.value ? "****" : value;
  return { numbersHidden, displayNumber };
}
