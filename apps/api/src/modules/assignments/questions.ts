import { Prisma } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import type { AnswerDto, QuestionDto } from './dto/assignment.dto';

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
export const round2 = (value: number) => Math.round(value * 100) / 100;

/** Pregunta tal como se guarda (Prisma) o se recibe (DTO): lo que hace falta para puntuar. */
export interface ScorableQuestion {
  id?: string;
  kind: string;
  options: unknown;
  correct: unknown;
  points: number | Prisma.Decimal;
}

export const isAutomatic = (kind: string) => kind === 'MULTIPLE_CHOICE' || kind === 'TRUE_FALSE';

/** Reglas por tipo: opción múltiple con 2–6 opciones y una correcta; V/F con booleano; el resto sin respuesta fija. */
export function validateQuestions(questions: QuestionDto[]): void {
  questions.forEach((q, index) => {
    const fail = (why: string) => {
      throw invalid('INVALID_QUESTION', `Pregunta ${index + 1}: ${why}.`, { index });
    };
    if (q.kind === 'MULTIPLE_CHOICE') {
      if (!q.options || q.options.length < 2) fail('necesita entre 2 y 6 opciones');
      if (!Number.isInteger(q.correct) || (q.correct as number) < 0 || (q.correct as number) >= q.options!.length) {
        fail('marca cuál de las opciones es la correcta');
      }
    } else if (q.kind === 'TRUE_FALSE') {
      if (q.options !== undefined) fail('verdadero/falso no lleva opciones');
      if (typeof q.correct !== 'boolean') fail('indica si la afirmación es verdadera o falsa');
    } else if (q.options !== undefined || q.correct !== undefined) {
      fail('una pregunta escrita o de archivo no lleva opciones ni respuesta correcta');
    }
    if ((q.pageFrom !== undefined || q.pageTo !== undefined) && !q.resourceId) {
      throw invalid('INVALID_RESOURCE_REF', `Pregunta ${index + 1}: indica el libro de esas páginas.`, { index });
    }
    if (q.pageFrom !== undefined && q.pageTo !== undefined && q.pageFrom > q.pageTo) {
      throw invalid('INVALID_RESOURCE_REF', `Pregunta ${index + 1}: la página inicial es mayor que la final.`, { index });
    }
  });
}

export const questionsTotal = (questions: { points: number | Prisma.Decimal }[]) =>
  round2(questions.reduce((total, q) => total + Number(q.points), 0));

export function questionRows(questions: QuestionDto[]) {
  return questions.map((q, index) => ({
    order: index + 1,
    kind: q.kind,
    prompt: q.prompt.trim(),
    options: q.options ? (q.options.map((o) => o.trim()) as Prisma.InputJsonValue) : Prisma.JsonNull,
    correct: q.correct === undefined ? Prisma.JsonNull : (q.correct as Prisma.InputJsonValue),
    points: q.points,
    resourceId: q.resourceId ?? null,
    pageFrom: q.pageFrom ?? null,
    pageTo: q.pageTo ?? null,
  }));
}

/** Convierte la respuesta recibida al JSON que se guarda, comprobando que encaja con el tipo de pregunta. */
export function answerJson(question: ScorableQuestion, answer: AnswerDto): Prisma.InputJsonValue {
  const fail = () => {
    throw invalid('INVALID_ANSWER', 'La respuesta no corresponde al tipo de pregunta.', { questionId: answer.questionId });
  };
  const given = ['text', 'choice', 'value', 'fileIds'].filter((k) => answer[k as keyof AnswerDto] !== undefined);
  switch (question.kind) {
    case 'TEXT':
      if (given.some((k) => k !== 'text')) fail();
      return { text: answer.text?.trim() ?? '' };
    case 'MULTIPLE_CHOICE': {
      const options = Array.isArray(question.options) ? question.options : [];
      if (given.some((k) => k !== 'choice') || answer.choice === undefined || answer.choice >= options.length) fail();
      return { choice: answer.choice! };
    }
    case 'TRUE_FALSE':
      if (given.some((k) => k !== 'value') || answer.value === undefined) fail();
      return { value: answer.value! };
    default:
      if (given.some((k) => k !== 'fileIds')) fail();
      return {};
  }
}

/** Puntos automáticos: completos si acierta, cero si no; null para preguntas que corrige el docente. */
export function autoScore(question: ScorableQuestion, answer: Prisma.JsonValue | null): number | null {
  if (!isAutomatic(question.kind)) return null;
  const given = (answer ?? {}) as { choice?: number; value?: boolean };
  const right = question.kind === 'MULTIPLE_CHOICE' ? given.choice === question.correct : given.value === question.correct;
  return right ? Number(question.points) : 0;
}
