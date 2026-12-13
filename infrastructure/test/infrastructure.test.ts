import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { InfrastructureStack } from '../lib/infrastructure-stack';

test('protects persistent data resources from accidental stack deletion', () => {
	const app = new cdk.App();
	const stack = new InfrastructureStack(app, 'TestStack');
	const template = Template.fromStack(stack);

	template.hasResource('AWS::DynamoDB::Table', {
		DeletionPolicy: 'Retain',
		UpdateReplacePolicy: 'Retain',
		Properties: {
			DeletionProtectionEnabled: true,
		},
	});
	template.hasResource('AWS::S3::Bucket', {
		DeletionPolicy: 'Retain',
		UpdateReplacePolicy: 'Retain',
		Properties: {
			VersioningConfiguration: { Status: 'Enabled' },
		},
	});
});

test('configures all Lambda functions on Node.js 24 LTS runtime', () => {
	const app = new cdk.App();
	const stack = new InfrastructureStack(app, 'TestRuntimeStack');
	const template = Template.fromStack(stack);

	template.resourceCountIs('AWS::Lambda::Function', 4);
	template.allResourcesProperties('AWS::Lambda::Function', {
		Runtime: 'nodejs24.x',
	});
});
