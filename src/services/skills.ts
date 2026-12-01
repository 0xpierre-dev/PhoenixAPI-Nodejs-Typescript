import type { RequestOptions } from "../connection.ts";
import type { Skill } from "../entities.ts";
import { Service, type Requester } from "./service.ts";

/**
 * Player, pet and partner skills. The `find*` methods reject with a
 * `PhoenixApiError` when the skill is not found.
 */
export class SkillService extends Service<"SkillManagerService"> {
  constructor(requester: Requester) {
    super(requester, "SkillManagerService");
  }

  async getSkills(options?: RequestOptions): Promise<Skill[]> {
    return (await this.call("getSkills", {}, options)).skills;
  }

  findSkillFromId(id: number, options?: RequestOptions): Promise<Skill> {
    return this.call("findSkillFromId", { id }, options);
  }

  findSkillFromVnum(vnum: number, options?: RequestOptions): Promise<Skill> {
    return this.call("findSkillFromVnum", { vnum }, options);
  }

  async getPetSkills(options?: RequestOptions): Promise<Skill[]> {
    return (await this.call("getPetSkills", {}, options)).skills;
  }

  findPetSkillFromId(id: number, options?: RequestOptions): Promise<Skill> {
    return this.call("findPetSkillFromId", { id }, options);
  }

  findPetSkillFromVnum(vnum: number, options?: RequestOptions): Promise<Skill> {
    return this.call("findPetSkillFromVnum", { vnum }, options);
  }

  async getPartnerSkills(options?: RequestOptions): Promise<Skill[]> {
    return (await this.call("getPartnerSkills", {}, options)).skills;
  }

  findPartnerSkillFromId(id: number, options?: RequestOptions): Promise<Skill> {
    return this.call("findPartnerSkillFromId", { id }, options);
  }

  findPartnerSkillFromVnum(vnum: number, options?: RequestOptions): Promise<Skill> {
    return this.call("findPartnerSkillFromVnum", { vnum }, options);
  }
}
