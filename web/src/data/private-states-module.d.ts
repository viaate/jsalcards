/** The states of the schools outside a district, which this build ships (tools/private-states.ts). */
declare module 'virtual:snowlight/private-states' {
  /** The states there are, two letters each, one after the other. */
  export const PRIVATE_STATES: string;
  /** One letter a school, in the directory's order: its state's place in that list, from "0". */
  export const PRIVATE_SCHOOLS: string;
}
