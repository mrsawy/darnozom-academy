import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { AuthSessionEntry, User, UserDocument } from '../../user/entities/user.entity';
import { Role } from '../../role/entities/role.entity';
import { TokenService } from './token.service';

export interface AuthTokenResult {
  access_token: string;
  refresh_token: string;
  sid: string;
  user: Record<string, unknown>;
}

/** Devices that can be signed in to one account at the same time; beyond this the oldest is evicted. */
export const MAX_SESSIONS_PER_USER = 20;

/** Builds the `$push` value that adds a session while keeping only the newest `MAX_SESSIONS_PER_USER`. */
export function pushSession(entry: AuthSessionEntry) {
  return { $each: [entry], $slice: -MAX_SESSIONS_PER_USER };
}

export function newSessionEntry(sid: string, rtid: string, now: Date): AuthSessionEntry {
  return { sid, rtid, previousRtid: null, rotatedAt: now, createdAt: now };
}

/**
 * Matches a user that currently has the session `sid` signed in. Also accepts the legacy single-session
 * field so devices that logged in before multi-device support keep working until they refresh.
 */
export function hasSessionFilter(userId: string, sid: string) {
  return { _id: userId, deletedAt: null, $or: [{ 'sessions.sid': sid }, { activeSessionId: sid }] };
}

@Injectable()
export class AuthSessionService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly tokenService: TokenService
  ) {}

  /**
   * Starts a new session for this login and issues its access + refresh tokens. Existing sessions on
   * other devices are left untouched, so an account can be signed in on any number of devices at once.
   */
  async createSessionAndIssueTokens(user: UserDocument & { role: Role }): Promise<AuthTokenResult> {
    const sid = randomUUID();
    const rtid = randomUUID();
    const now = new Date();

    await this.userModel.updateOne(
      { _id: user._id },
      { $push: { sessions: pushSession(newSessionEntry(sid, rtid, now)) }, $set: { activeSessionUpdatedAt: now, lastLogin: now } }
    );

    const doc = user as unknown as UserDocument;
    const userObject: Record<string, unknown> = doc.toObject ? (doc.toObject() as Record<string, unknown>) : ({ ...user } as Record<string, unknown>);
    const payload: Record<string, unknown> = { ...userObject, password: undefined, activeSessionId: sid };

    const access_token = this.tokenService.generateToken({ _id: user._id.toString(), sid });
    const refresh_token = this.tokenService.generateRefreshToken({ _id: user._id.toString(), sid, rtid });

    return { access_token, refresh_token, sid, user: payload };
  }
}
