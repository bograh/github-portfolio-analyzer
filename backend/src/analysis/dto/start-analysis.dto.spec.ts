import { validate } from 'class-validator';
import { StartAnalysisDto } from './start-analysis.dto';

describe('StartAnalysisDto', () => {
  it.each([
    [['TypeScript', null], 0],
    [[], 1],
    [['', 'Go'], 1],
    [['Go', 'Go'], 1],
    [[42], 1],
  ])('validates languages %p', async (languages, expectedErrors) => {
    const dto = new StartAnalysisDto();
    dto.languages = languages as Array<string | null>;

    const errors = await validate(dto);

    expect(errors).toHaveLength(expectedErrors);
  });

  it('validates the optional since date', async () => {
    const dto = new StartAnalysisDto();
    dto.languages = ['TypeScript'];
    dto.since = 'not-a-date';

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'since')).toBe(true);
  });
});
