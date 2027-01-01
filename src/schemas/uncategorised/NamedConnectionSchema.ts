export interface NamedConnectionSchema {
    /**
     * @maxLength 4096
     */
    state: string;
    /**
     * @minLength 1
     * @maxLength 256
     */
    name: string;
}
