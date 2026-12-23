import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  Poster,
  PosterDocument,
  PosterQuestion,
  PosterQuestionDocument,
} from '@poster-parlor-api/models';
import { Model, Types } from 'mongoose';

@Injectable()
export class PosterQuestionService {
  constructor(
    @InjectModel(PosterQuestion.name)
    private readonly questionModel: Model<PosterQuestionDocument>,
    @InjectModel(Poster.name)
    private readonly posterModel: Model<PosterDocument>,
  ) {}

  async getAdminQuestions(pageValue?: string, limitValue?: string) {
    const page = this.parsePositiveInteger(pageValue, 1, 100000);
    const limit = this.parsePositiveInteger(limitValue, 20, 50);
    const skip = (page - 1) * limit;

    const [questions, total] = await Promise.all([
      this.questionModel
        .find({})
        .populate({ path: 'userId', select: 'name email' })
        .populate({ path: 'posterId', select: 'title' })
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.questionModel.countDocuments({}).exec(),
    ]);

    return {
      questions: questions.map((question) => ({
        id: String(question._id),
        posterId: String(
          typeof question.posterId === 'object' &&
          '_id' in question.posterId
            ? question.posterId._id
            : question.posterId,
        ),
        posterTitle:
          typeof question.posterId === 'object' &&
          'title' in question.posterId &&
          typeof question.posterId.title === 'string'
            ? question.posterId.title
            : 'Unknown poster',
        question: question.question,
        answer: this.toPublicAnswer(question.answer),
        isVisible: question.isVisible,
        askedBy:
          typeof question.userId === 'object' &&
          'name' in question.userId &&
          typeof question.userId.name === 'string'
            ? question.userId.name
            : 'Customer',
        askedByEmail:
          typeof question.userId === 'object' &&
          'email' in question.userId &&
          typeof question.userId.email === 'string'
            ? question.userId.email
            : null,
        createdAt: question.createdAt,
        updatedAt: question.updatedAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getPosterQuestions(
    posterId: string,
    pageValue?: string,
    limitValue?: string,
  ) {
    this.validateObjectId(posterId, 'poster');

    const poster = await this.posterModel
      .findOne({ _id: posterId, isPublished: true })
      .select('_id')
      .lean()
      .exec();
    if (!poster) {
      throw new NotFoundException('Poster not found');
    }

    const page = this.parsePositiveInteger(pageValue, 1, 100000);
    const limit = this.parsePositiveInteger(limitValue, 10, 50);
    const skip = (page - 1) * limit;

    const posterObjectId = new Types.ObjectId(posterId);
    const filter = {
      posterId: { $in: [posterObjectId, posterId] },
      isVisible: true,
    };
    const [questions, total] = await Promise.all([
      this.questionModel
        .find(filter)
        .populate({ path: 'userId', select: 'name' })
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.questionModel.countDocuments(filter).exec(),
    ]);

    return {
      questions: questions.map((question) => ({
        id: String(question._id),
        posterId: String(question.posterId),
        question: question.question,
        answer: this.toPublicAnswer(question.answer),
        askedBy:
          typeof question.userId === 'object' &&
          'name' in question.userId &&
          typeof question.userId.name === 'string'
            ? question.userId.name
            : 'Customer',
        createdAt: question.createdAt,
        updatedAt: question.updatedAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async createQuestion(posterId: string, userId: string, question: string) {
    this.validateObjectId(posterId, 'poster');
    this.validateObjectId(userId, 'user');
    this.validateQuestion(question);

    const poster = await this.posterModel
      .findOne({ _id: posterId, isPublished: true })
      .select('_id')
      .lean()
      .exec();
    if (!poster) {
      throw new NotFoundException('Poster not found');
    }

    const created = await this.questionModel.create({
      posterId: new Types.ObjectId(posterId),
      userId: new Types.ObjectId(userId),
      question: question.trim(),
      isVisible: true,
    });

    return this.toCustomerQuestion(created);
  }

  async updateQuestion(
    questionId: string,
    userId: string,
    question: string,
  ) {
    this.validateObjectId(questionId, 'question');
    this.validateObjectId(userId, 'user');
    this.validateQuestion(question);

    const existing = await this.questionModel.findById(questionId).exec();
    if (!existing) {
      throw new NotFoundException('Question not found');
    }
    if (String(existing.userId) !== userId) {
      throw new ForbiddenException('You can only edit your own questions');
    }

    existing.question = question.trim();
    await existing.save();
    return this.toCustomerQuestion(existing);
  }

  async deleteQuestion(questionId: string, userId: string) {
    this.validateObjectId(questionId, 'question');
    this.validateObjectId(userId, 'user');

    const existing = await this.questionModel.findById(questionId).exec();
    if (!existing) {
      throw new NotFoundException('Question not found');
    }
    if (String(existing.userId) !== userId) {
      throw new ForbiddenException('You can only delete your own questions');
    }

    await existing.deleteOne();
    return { id: questionId, deleted: true };
  }

  async upsertAnswer(questionId: string, adminId: string, text: string) {
    this.validateObjectId(questionId, 'question');
    this.validateObjectId(adminId, 'admin');
    this.validateAnswer(text);

    const question = await this.questionModel.findById(questionId).exec();
    if (!question) {
      throw new NotFoundException('Question not found');
    }

    const now = new Date();
    question.answer = {
      text: text.trim(),
      answeredBy: new Types.ObjectId(adminId),
      answeredAt: now,
    };
    await question.save();

    return {
      id: String(question._id),
      answer: this.toPublicAnswer(question.answer),
      updatedAt: question.updatedAt,
    };
  }

  async deleteAnswer(questionId: string) {
    this.validateObjectId(questionId, 'question');

    const question = await this.questionModel.findById(questionId).exec();
    if (!question) {
      throw new NotFoundException('Question not found');
    }
    if (!question.answer) {
      return { id: questionId, deleted: false };
    }

    question.answer = undefined;
    await question.save();
    return { id: questionId, deleted: true };
  }

  async updateVisibility(questionId: string, isVisible: boolean) {
    this.validateObjectId(questionId, 'question');
    if (typeof isVisible !== 'boolean') {
      throw new BadRequestException('isVisible must be a boolean');
    }

    const question = await this.questionModel.findById(questionId).exec();
    if (!question) {
      throw new NotFoundException('Question not found');
    }

    question.isVisible = isVisible;
    await question.save();
    return {
      id: String(question._id),
      isVisible: question.isVisible,
      updatedAt: question.updatedAt,
    };
  }

  private validateQuestion(question: string): void {
    const normalized = question?.trim() ?? '';
    if (normalized.length < 3) {
      throw new BadRequestException(
        'Question must contain at least 3 characters',
      );
    }
    if (normalized.length > 500) {
      throw new BadRequestException(
        'Question must contain at most 500 characters',
      );
    }
  }

  private validateAnswer(answer: string): void {
    const normalized = answer?.trim() ?? '';
    if (normalized.length < 1) {
      throw new BadRequestException('Answer is required');
    }
    if (normalized.length > 1000) {
      throw new BadRequestException(
        'Answer must contain at most 1000 characters',
      );
    }
  }

  private parsePositiveInteger(
    value: string | undefined,
    fallback: number,
    maximum: number,
  ): number {
    if (value === undefined || value.trim() === '') {
      return fallback;
    }
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException('Pagination values must be positive integers');
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      throw new BadRequestException('Pagination values must be positive integers');
    }
    return Math.min(parsed, maximum);
  }

  private validateObjectId(id: string, label: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(`Invalid ${label} id`);
    }
  }

  private toCustomerQuestion(question: PosterQuestionDocument) {
    return {
      id: String(question._id),
      posterId: String(question.posterId),
      question: question.question,
      answer: this.toPublicAnswer(question.answer),
      createdAt: question.createdAt,
      updatedAt: question.updatedAt,
    };
  }

  private toPublicAnswer(answer: PosterQuestionDocument['answer']) {
    if (!answer) {
      return null;
    }
    return {
      text: answer.text,
      answeredAt: answer.answeredAt,
    };
  }
}
