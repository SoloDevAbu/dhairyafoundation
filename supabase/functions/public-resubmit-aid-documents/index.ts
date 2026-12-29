import { aidEndpoint } from "../_shared/medical-aid.ts";

Deno.serve(aidEndpoint("replace"));
