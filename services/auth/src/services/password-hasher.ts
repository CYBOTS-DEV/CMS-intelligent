import bcrypt from "bcryptjs";

export interface PasswordHasher {
    hash(plain: string): Promise<string>;
    verify(plain: string, hash: string): Promise<boolean>;
}

export class BcryptPasswordHasher implements PasswordHasher {
    constructor(private readonly cost = 12) {}

    hash(plain: string): Promise<string> {
        return bcrypt.hash(plain, this.cost);
    }

    verify(plain: string, hash: string): Promise<boolean> {
        return bcrypt.compare(plain, hash);
    }
}
